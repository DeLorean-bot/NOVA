#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include "installer-update.h"
#include <bcrypt.h>
#include <shlobj.h>
#include <wincrypt.h>
#include <winhttp.h>
#include <array>
#include <charconv>
#include <string_view>

namespace {
constexpr wchar_t ReleaseRoot[] = L"/DeLorean-bot/NOVA/releases/";
constexpr std::uint64_t MaxPackageSize = 1024ull * 1024 * 1024;
using Version = std::array<unsigned int, 3>;
using Digest = std::array<BYTE, 64>;

struct HttpHandle {
    HINTERNET value;
    ~HttpHandle() { if (value) WinHttpCloseHandle(value); }
};

HINTERNET openSession() {
    const auto session = WinHttpOpen(L"NOVA Setup", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                                    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return nullptr;
    DWORD redirects = WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP;
    if (WinHttpSetTimeouts(session, 2500, 3000, 3000, 3500) &&
        WinHttpSetOption(session, WINHTTP_OPTION_REDIRECT_POLICY, &redirects, sizeof(redirects))) return session;
    WinHttpCloseHandle(session);
    return nullptr;
}

struct FileHandle {
    HANDLE value;
    ~FileHandle() { if (value != INVALID_HANDLE_VALUE) CloseHandle(value); }
};

struct Sha512 {
    BCRYPT_ALG_HANDLE provider{};
    BCRYPT_HASH_HANDLE hash{};

    bool open() {
        return BCryptOpenAlgorithmProvider(&provider, BCRYPT_SHA512_ALGORITHM, nullptr, 0) >= 0 &&
               BCryptCreateHash(provider, &hash, nullptr, 0, nullptr, 0, 0) >= 0;
    }
    bool add(BYTE *data, DWORD size) const { return BCryptHashData(hash, data, size, 0) >= 0; }
    bool matches(const Digest &expected) const {
        Digest actual{};
        return BCryptFinishHash(hash, actual.data(), static_cast<ULONG>(actual.size()), 0) >= 0 && actual == expected;
    }
    ~Sha512() {
        if (hash) BCryptDestroyHash(hash);
        if (provider) BCryptCloseAlgorithmProvider(provider, 0);
    }
};

bool parseVersion(std::string_view text, Version &version) {
    if (text.empty() || text.size() > 24) return false;
    const char *cursor = text.data();
    const char *end = cursor + text.size();
    for (unsigned int &part : version) {
        const auto result = std::from_chars(cursor, end, part);
        if (result.ec != std::errc{}) return false;
        if (&part == &version.back()) return result.ptr == end;
        if (result.ptr == end || *result.ptr != '.') return false;
        cursor = result.ptr + 1;
    }
    return false;
}

std::string_view manifestField(std::string_view file, std::string_view prefix) {
    // electron-builder writes these fixed fields as single-line scalars.
    while (!file.empty()) {
        const auto end = file.find('\n');
        auto line = file.substr(0, end);
        if (!line.empty() && line.back() == '\r') line.remove_suffix(1);
        if (line.substr(0, prefix.size()) == prefix) return line.substr(prefix.size());
        if (end == std::string_view::npos) break;
        file.remove_prefix(end + 1);
    }
    return {};
}

template <typename Write>
bool fetch(HINTERNET server, const std::wstring &path, ULONGLONG deadline, const std::atomic_bool &cancelled, Write write,
           const wchar_t *headers = WINHTTP_NO_ADDITIONAL_HEADERS) {
    if (cancelled) return false;
    const HttpHandle request{WinHttpOpenRequest(server, L"GET", path.c_str(), nullptr, WINHTTP_NO_REFERER,
                                               WINHTTP_DEFAULT_ACCEPT_TYPES, WINHTTP_FLAG_SECURE | WINHTTP_FLAG_REFRESH)};
    if (!request.value || !WinHttpSendRequest(request.value, headers, headers ? static_cast<DWORD>(-1) : 0,
                                              WINHTTP_NO_REQUEST_DATA, 0, 0, 0) || cancelled ||
        !WinHttpReceiveResponse(request.value, nullptr)) return false;

    DWORD status{}, size = sizeof(status);
    if (!WinHttpQueryHeaders(request.value, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                             WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX) || status != 200) return false;

    std::array<BYTE, 64 * 1024> data;
    while (!cancelled && GetTickCount64() < deadline) {
        DWORD count{};
        if (!WinHttpReadData(request.value, data.data(), static_cast<DWORD>(data.size()), &count)) return false;
        if (!count) return !cancelled;
        if (!write(data.data(), count)) return false;
    }
    return false;
}

HANDLE openVerified(const std::wstring &path, const Digest &expected, std::uint64_t size, const std::atomic_bool &cancelled) {
    FileHandle file{CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                                FILE_FLAG_SEQUENTIAL_SCAN | FILE_FLAG_OPEN_REPARSE_POINT, nullptr)};
    if (file.value == INVALID_HANDLE_VALUE) return INVALID_HANDLE_VALUE;
    BY_HANDLE_FILE_INFORMATION info{};
    LARGE_INTEGER length{};
    if (!GetFileInformationByHandle(file.value, &info) || (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) ||
        !GetFileSizeEx(file.value, &length) || static_cast<std::uint64_t>(length.QuadPart) != size) return INVALID_HANDLE_VALUE;
    Sha512 sha;
    if (!sha.open()) return INVALID_HANDLE_VALUE;
    std::array<BYTE, 64 * 1024> data;
    while (!cancelled) {
        DWORD count{};
        if (!ReadFile(file.value, data.data(), static_cast<DWORD>(data.size()), &count, nullptr)) break;
        if (!count && sha.matches(expected)) {
            const HANDLE verified = file.value;
            file.value = INVALID_HANDLE_VALUE;
            return verified;
        }
        if (!count || !sha.add(data.data(), count)) break;
    }
    return INVALID_HANDLE_VALUE;
}

std::wstring cacheDirectory() {
    PWSTR local{};
    if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &local))) return {};
    const std::wstring directory = std::wstring(local) + L"\\NOVA Setup";
    CoTaskMemFree(local);
    CreateDirectoryW(directory.c_str(), nullptr);
    const DWORD attributes = GetFileAttributesW(directory.c_str());
    if (attributes == INVALID_FILE_ATTRIBUTES || !(attributes & FILE_ATTRIBUTE_DIRECTORY) ||
        (attributes & FILE_ATTRIBUTE_REPARSE_POINT)) return {};
    return directory;
}

} // namespace

void SetupUpdate::start(const std::wstring &version) {
    try {
        worker = std::thread([this, version] {
            try { check(version); } catch (...) {}
            if (stage == UpdateStage::Connecting || stage == UpdateStage::Downloading) stage = UpdateStage::Unavailable;
        });
    } catch (...) {
        stage = UpdateStage::Unavailable;
    }
}

SetupUpdate::~SetupUpdate() {
    {
        const std::lock_guard lock(downloadMutex);
        cancelled = true;
    }
    downloadSignal.notify_one();
    if (worker.joinable()) worker.join();
    if (verifiedFile != INVALID_HANDLE_VALUE) CloseHandle(verifiedFile);
}

void SetupUpdate::allowDownload() {
    {
        const std::lock_guard lock(downloadMutex);
        downloadAllowed = true;
    }
    downloadSignal.notify_one();
}

void SetupUpdate::check(const std::wstring &currentVersion) {
    Version current{}, latest{};
    std::string asciiVersion;
    for (wchar_t character : currentVersion) {
        if (character != L'.' && (character < L'0' || character > L'9')) return;
        asciiVersion += static_cast<char>(character);
    }
    if (!parseVersion(asciiVersion, current)) return;

    const HttpHandle session{openSession()};
    if (!session.value) return;
    const HttpHandle server{WinHttpConnect(session.value, L"github.com", INTERNET_DEFAULT_HTTPS_PORT, 0)};
    if (!server.value) return;

    std::string metadata;
    if (!fetch(server.value, std::wstring(ReleaseRoot) + L"latest/download/latest.yml", GetTickCount64() + 7000, cancelled,
               [&metadata](const BYTE *data, DWORD count) {
                   if (metadata.size() + count > 16 * 1024) return false;
                   metadata.append(reinterpret_cast<const char *>(data), count);
                   return true;
               })) return;
    const auto version = manifestField(metadata, "version: ");
    if (!parseVersion(version, latest)) return;
    if (latest <= current) {
        stage = UpdateStage::Current;
        return;
    }

    const std::string filename = "NOVA-Setup-" + std::string(version) + ".exe";
    if (manifestField(metadata, "path: ") != filename) return;
    const auto checksum = manifestField(metadata, "sha512: ");
    Digest expected{};
    DWORD bytes = static_cast<DWORD>(expected.size());
    if (checksum.size() != 88 || !CryptStringToBinaryA(checksum.data(), static_cast<DWORD>(checksum.size()),
                                                        CRYPT_STRING_BASE64 | CRYPT_STRING_STRICT, expected.data(), &bytes,
                                                        nullptr, nullptr) || bytes != expected.size()) return;
    const auto sizeText = manifestField(metadata, "    size: ");
    std::uint64_t size{};
    if (sizeText.empty()) return;
    const auto sizeResult = std::from_chars(sizeText.data(), sizeText.data() + sizeText.size(), size);
    if (sizeResult.ec != std::errc{} || sizeResult.ptr != sizeText.data() + sizeText.size() || !size || size > MaxPackageSize) return;

    const auto directory = cacheDirectory();
    if (directory.empty() || cancelled) return;
    installer = directory + L"\\NOVA-Setup.exe";
    verifiedFile = openVerified(installer, expected, size, cancelled);
    if (verifiedFile != INVALID_HANDLE_VALUE) {
        stage = UpdateStage::Ready;
        return;
    }
    if (cancelled) return;

    stage = UpdateStage::Downloading;
    {
        std::unique_lock lock(downloadMutex);
        downloadSignal.wait(lock, [this] { return downloadAllowed || cancelled; });
        if (cancelled) return;
    }
    const auto remote = std::wstring(ReleaseRoot) + L"download/v" + std::wstring(version.begin(), version.end()) +
                        L"/" + std::wstring(filename.begin(), filename.end());
    wchar_t partial[MAX_PATH];
    if (!GetTempFileNameW(directory.c_str(), L"NVA", 0, partial)) return;
    struct PartialFile {
        const wchar_t *path;
        ~PartialFile() { DeleteFileW(path); }
    } cleanup{partial};
    {
        const FileHandle file{CreateFileW(partial, GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
                                           FILE_FLAG_SEQUENTIAL_SCAN | FILE_FLAG_OPEN_REPARSE_POINT, nullptr)};
        if (file.value == INVALID_HANDLE_VALUE) return;
        std::uint64_t received{};
        if (!fetch(server.value, remote, GetTickCount64() + 5 * 60 * 1000, cancelled,
                   [&](const BYTE *data, DWORD count) {
                       received += count;
                       DWORD written{};
                       if (received > size || !WriteFile(file.value, data, count, &written, nullptr) || written != count) return false;
                       downloadPercent = static_cast<int>(received * 100 / size);
                       return true;
                   }) || received != size || !FlushFileBuffers(file.value)) return;
    }
    {
        const FileHandle verified{openVerified(partial, expected, size, cancelled)};
        if (verified.value == INVALID_HANDLE_VALUE) return;
    }
    if (cancelled || !MoveFileExW(partial, installer.c_str(), MOVEFILE_REPLACE_EXISTING)) return;
    verifiedFile = openVerified(installer, expected, size, cancelled);
    if (verifiedFile != INVALID_HANDLE_VALUE) stage = UpdateStage::Ready;
}
