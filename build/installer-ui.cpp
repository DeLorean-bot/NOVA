#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define GDIPVER 0x0110
#include <windows.h>
#include <windowsx.h>
#include <dwmapi.h>
#include <commctrl.h>
#include <shellapi.h>
#include <shobjidl.h>
#include <shlwapi.h>
#include <gdiplus.h>
#include <tlhelp32.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>
#include "installer-update.h"

#ifndef _M_IX86
#error The NSIS installer uses a 32-bit host.
#endif
#pragma comment(linker, "/export:NovaShowSetup=_NovaShowSetup@40")

namespace {
using namespace Gdiplus;

constexpr COLORREF Canvas = RGB(16, 17, 23);
constexpr COLORREF Field = RGB(28, 30, 40);
constexpr COLORREF Border = RGB(48, 51, 62);
constexpr COLORREF Text = RGB(244, 245, 250);
constexpr COLORREF Muted = RGB(166, 173, 189);
constexpr COLORREF Blue = RGB(49, 126, 238);
constexpr int Width = 496, Height = 362, HeaderHeight = 110;
constexpr DWORD RevealTime = 250;
ULONGLONG nowMs() {
    using namespace std::chrono;
    return duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count();
}
PrivateFontCollection* typefaces{};
constexpr UINT_PTR Timer = 1, Motion = 2;
constexpr UINT StageMessage = WM_APP + 41;
// The NSIS engine returns this after registering a manual installation.
constexpr DWORD ManualInstallComplete = 73;
constexpr wchar_t ClassName[] = L"NOVA.Setup.Window";
enum Control { Close = 100, Browse, Scope, Primary, Minimize, Cancel };
enum class Page { Connecting, Downloading, Folder, Installing, Ready, Failed };

HINSTANCE module;

bool appIsRunning(const std::wstring &filename) {
    const HANDLE processes = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (processes == INVALID_HANDLE_VALUE) return false;
    PROCESSENTRY32W entry{sizeof(entry)};
    bool running = false;
    for (BOOL more = Process32FirstW(processes, &entry); more; more = Process32NextW(processes, &entry)) {
        if (_wcsicmp(entry.szExeFile, filename.c_str()) == 0) {
            running = true;
            break;
        }
    }
    CloseHandle(processes);
    return running;
}

struct Setup {
    HWND window{}, path{}, browse{}, scope{}, close{}, primary{}, minimize{}, cancel{}, hotCaption{};
    HFONT brand{}, font{}, title{}, label{}, pathFont{};
    HBRUSH field{};
    HANDLE installProcess{}, handoffThread{};
    SetupUpdate update;
    int step{1};

    std::wstring version, installer, product, userPath, machinePath, selectedPath, launchPath, pathError, testProfile;
    Image *logo{};
    std::unique_ptr<Bitmap> header;
    void createHeader();
    ULONGLONG stepStart{};
    Page page{Page::Folder};
    UINT dpi{96};
    bool russian{}, allUsers{}, animate{}, checkRelease{}, updateUnavailable{};
    ULONGLONG pageStart{};
    float ease(ULONGLONG start, int delay, int duration) const {
        if (!animate || !start) return 1.f;
        const float u = std::clamp((static_cast<float>(nowMs()-start)-delay)/duration,0.f,1.f);
        return u*u*(3.f-2.f*u);
    }
    int result{-1};
    static constexpr int viewWidth = Width, viewHeight = Height;
    const wchar_t *t(const wchar_t *english, const wchar_t *russianText) const {
        return russian ? russianText : english;
    }
    int px(int value) const { return MulDiv(value, dpi, 96); }
    RECT rect(int x, int y, int width, int height) const {
        return {px(x), px(y), px(x + width), px(y + height)};
    }
    HFONT makeFont(int size, int weight) const {
        return CreateFontW(-px(size), 0, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET,
                           OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
                           DEFAULT_PITCH, L"Segoe UI");
    }
    HWND button(int id, int x, int y, int width, int height) const {
        return CreateWindowW(L"BUTTON", L"", WS_CHILD | WS_TABSTOP | BS_OWNERDRAW,
                             px(x), px(y), px(width), px(height), window,
                             reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)), module, nullptr);
    }
    std::wstring pathText() const {
        std::wstring value(static_cast<size_t>(GetWindowTextLengthW(path)) + 1, L'\0');
        value.resize(GetWindowTextW(path, value.data(), static_cast<int>(value.size())));
        return value;
    }
    const std::wstring &defaultPath() const { return allUsers ? machinePath : userPath; }
    bool busy() const { return page == Page::Installing; }
    bool updating() const { return page == Page::Connecting || page == Page::Downloading; }
    std::wstring status() const {
        if (page == Page::Downloading) return t(L"Downloading the latest version", L"Загружаем новую версию");
        if (page == Page::Ready) return t(L"Installation complete", L"Установка завершена");
        if (step == 4) return t(L"Finishing installation", L"Завершаем установку");
        if (step == 3) return t(L"Registering NOVA in Windows", L"Регистрируем NOVA в Windows");
        if (step == 2) return t(L"Unpacking and copying files", L"Распаковываем и копируем файлы");
        return t(L"Preparing installation", L"Подготавливаем установку");
    }
    float reveal() const {
        if (!animate) return 1.f;
        return std::min(1.0f, static_cast<float>(nowMs() - pageStart) / RevealTime);
    }

    void createControls();
    void render(HDC dc) const;

    void drawCaptionButton(Graphics &graphics, HWND button, RECT bounds) const;
    void paint(HDC dc) const;
    void drawButton(const DRAWITEMSTRUCT &buttonInfo) const;
    void showPage(Page next);
    void chooseFolder();
    void install();
    bool openUpdate();
    void poll();
    void command(int id);
};

Color colorref(COLORREF value) {
    return Color(GetRValue(value), GetGValue(value), GetBValue(value));
}

struct PaintBuffer {
    HDC dc{};
    HBITMAP bitmap{};
    HGDIOBJ previous{};
    void *bits{};

    PaintBuffer(HDC target, int width, int height) {
        BITMAPINFO info{};
        info.bmiHeader.biSize = sizeof(info.bmiHeader);
        info.bmiHeader.biWidth = width;
        info.bmiHeader.biHeight = -height;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        dc = CreateCompatibleDC(target);
        bitmap = CreateDIBSection(target, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
        if (dc && bitmap) previous = SelectObject(dc, bitmap);
    }

    ~PaintBuffer() {
        if (previous) SelectObject(dc, previous);
        if (bitmap) DeleteObject(bitmap);
        if (dc) DeleteDC(dc);
    }

    PaintBuffer(const PaintBuffer &) = delete;
    PaintBuffer &operator=(const PaintBuffer &) = delete;
};

void roundFill(Graphics &graphics, const RECT &bounds, int radius, COLORREF color, COLORREF outline) {
    const REAL x = static_cast<REAL>(bounds.left), y = static_cast<REAL>(bounds.top);
    const REAL w = static_cast<REAL>(bounds.right - bounds.left - 1);
    const REAL h = static_cast<REAL>(bounds.bottom - bounds.top - 1);
    const REAL d = static_cast<REAL>(radius * 2);
    GraphicsPath shape;
    shape.AddArc(x, y, d, d, 180, 90);
    shape.AddArc(x + w - d, y, d, d, 270, 90);
    shape.AddArc(x + w - d, y + h - d, d, d, 0, 90);
    shape.AddArc(x, y + h - d, d, d, 90, 90);
    shape.CloseFigure();
    SolidBrush fill(colorref(color));
    Pen border(colorref(outline));
    graphics.FillPath(&fill, &shape);
    graphics.DrawPath(&border, &shape);
}

void write(HDC dc, RECT box, HFONT font, COLORREF color, const wchar_t *text, UINT flags) {
    LOGFONTW lf{};
    GetObjectW(font, sizeof(lf), &lf);
    Graphics g(dc);
    g.SetTextRenderingHint(TextRenderingHintAntiAlias);
    const bool bold=lf.lfWeight>=FW_SEMIBOLD;
    Font face(typefaces ? (bold ? L"Nova UI Strong" : L"Nova UI Text") :
              (bold ? L"Segoe UI Semibold" : L"Segoe UI"),
              static_cast<REAL>(-lf.lfHeight), FontStyleRegular, UnitPixel,typefaces);
    StringFormat format;
    format.SetAlignment(flags & DT_CENTER ? StringAlignmentCenter :
                        flags & DT_RIGHT ? StringAlignmentFar : StringAlignmentNear);
    if (flags & DT_VCENTER) format.SetLineAlignment(StringAlignmentCenter);
    if (flags & DT_SINGLELINE) format.SetFormatFlags(StringFormatFlagsNoWrap);
    SolidBrush ink(colorref(color));
    const RectF area(static_cast<REAL>(box.left),static_cast<REAL>(box.top),
                     static_cast<REAL>(box.right-box.left), static_cast<REAL>(box.bottom-box.top));
    g.DrawString(text,-1,&face,area,&format,&ink);
}

RECT childBounds(HWND child, HWND parent) {
    RECT bounds{};
    GetWindowRect(child, &bounds);
    MapWindowPoints(nullptr, parent, reinterpret_cast<POINT *>(&bounds), 2);
    return bounds;
}

LRESULT CALLBACK captionButtonProc(HWND button, UINT message, WPARAM wParam, LPARAM lParam, UINT_PTR id, DWORD_PTR data) {
    auto &setup = *reinterpret_cast<Setup *>(data);
    const auto repaint = [&] {
        const auto bounds = childBounds(button, setup.window);
        RedrawWindow(setup.window, &bounds, nullptr, RDW_INVALIDATE | RDW_NOCHILDREN);
    };
    switch (message) {
        case WM_PAINT: ValidateRect(button, nullptr); repaint(); return 0;
        case WM_ERASEBKGND: return 1;
        case WM_PRINT:
        case WM_PRINTCLIENT: return 0;
        case WM_SETFOCUS: case WM_KILLFOCUS: case WM_LBUTTONDOWN: case WM_LBUTTONUP:
            repaint();
            break;
        case WM_MOUSEMOVE:
            if (setup.hotCaption != button) {
                setup.hotCaption = button;
                TRACKMOUSEEVENT tracking{sizeof(tracking), TME_LEAVE, button, 0};
                TrackMouseEvent(&tracking);
                repaint();
            }
            break;
        case WM_MOUSELEAVE:
            if (setup.hotCaption == button) setup.hotCaption = nullptr;
            repaint();
            break;
        case WM_NCDESTROY: RemoveWindowSubclass(button, captionButtonProc, id); break;
    }
    return DefSubclassProc(button, message, wParam, lParam);
}

void Setup::createControls() {
    createHeader();
    brand = makeFont(18, FW_SEMIBOLD);
    font = makeFont(14, FW_NORMAL);
    title = makeFont(22, FW_SEMIBOLD);
    label = makeFont(14, FW_SEMIBOLD);
    pathFont = makeFont(13, FW_NORMAL);
    field = CreateSolidBrush(Field);
    minimize = button(Minimize, viewWidth - 76, 6, 32, 32);
    SetWindowTextW(minimize, t(L"Minimize", L"Свернуть"));
    close = button(Close, viewWidth - 40, 6, 32, 32);
    SetWindowTextW(close, t(L"Close", L"Закрыть"));
    SetWindowSubclass(minimize, captionButtonProc, Minimize, reinterpret_cast<DWORD_PTR>(this));
    SetWindowSubclass(close, captionButtonProc, Close, reinterpret_cast<DWORD_PTR>(this));
    path = CreateWindowW(L"EDIT", defaultPath().c_str(), WS_CHILD | WS_TABSTOP | ES_AUTOHSCROLL,
                         px(74), px(202), px(279), px(20), window, nullptr, module, nullptr);
    SendMessageW(path, WM_SETFONT, reinterpret_cast<WPARAM>(pathFont), FALSE);
    SendMessageW(path, EM_SETLIMITTEXT, 240, 0);
    browse = button(Browse, 360, 194, 98, 34);
    SetWindowTextW(browse, t(L"Change", L"Изменить"));
    scope = button(Scope, 32, 292, 142, 44);
    cancel = button(Cancel, 182, 292, 106, 44);
    SetWindowTextW(cancel, t(L"Cancel", L"Отмена"));
    primary = button(Primary, 296, 292, 168, 44);
    for (HWND control : {browse,scope,primary,cancel})
        SetWindowSubclass(control,captionButtonProc,GetDlgCtrlID(control),reinterpret_cast<DWORD_PTR>(this));
    showPage(checkRelease ? Page::Connecting : Page::Folder);
}

// The header is drawn once at the window's DPI. All pages share the same artwork.
void Setup::createHeader() {
    const int w=px(Width), h=px(144);
    header=std::make_unique<Bitmap>(w,h,PixelFormat32bppRGB);
    BitmapData data{};
    Rect bounds(0,0,w,h);
    if (header->LockBits(&bounds,ImageLockModeWrite,PixelFormat32bppRGB,&data)!=Ok) {
        header.reset();
        return;
    }
    for (int x=0;x<w;++x) {
        const double u=double(x)/w;
        const double line=0.51+0.22*std::sin(u*6.7-0.46);
        const double seam=0.63+0.14*std::sin(u*7.9+1.6);
        const double sides=std::pow(std::abs(2*u-1),1.5);
        for(int y=0;y<h;++y) {
            const double v=double(y)/h;
            const double d=v-line, s=v-seam;
            const double a=std::exp(-std::abs(d)*(d>0?9:42))+.48*std::exp(-std::abs(d)*220);
            const double b=std::exp(-std::abs(s)*(s>0?39:10))+.24*std::exp(-std::abs(s)*180);
            const double glow=(1-v)*(.23+1.2*sides)+sides*(a+.74*b);
            const double fade=std::min(1.,(1-v)*4);
            const auto channel=[&](int base,double light) {return static_cast<unsigned>(std::min(255.,base+light*fade));};
            auto* row=reinterpret_cast<unsigned*>(static_cast<BYTE*>(data.Scan0)+y*data.Stride);
            row[x]=0xff000000u | (channel(16,glow*(22+25*u))<<16) |
                   (channel(17,glow*(53-22*u)+sides*a*39)<<8) | channel(23,glow*109);
        }
    }
    header->UnlockBits(&data);
}

void Setup::render(HDC dc) const {
    const bool folder=page==Page::Folder;
    const bool ready=page==Page::Ready;
    const bool failed=page==Page::Failed;
    const bool download=page==Page::Downloading;
    const int percent=std::clamp(update.downloadPercent.load(),0,100);
    const UINT row=DT_SINGLELINE|DT_VCENTER, center=row|DT_CENTER;
    {
        Graphics g(dc);
        g.SetSmoothingMode(SmoothingModeAntiAlias);
        g.SetInterpolationMode(InterpolationModeHighQualityBicubic);
        g.Clear(colorref(Canvas));
        if (header) g.DrawImage(header.get(),0,0,px(Width),px(144));
        if (logo && logo->GetLastStatus()==Ok) g.DrawImage(logo,Rect(px(165),px(46),px(166),px(44)));
        drawCaptionButton(g,minimize,rect(Width-76,6,32,32));
        drawCaptionButton(g,close,rect(Width-40,6,32,32));
        if (folder) {
            roundFill(g,rect(32,188,432,46),px(12),Field,GetFocus()==path ? Blue : Border);
            const auto state = g.Save();
            g.ScaleTransform(dpi/96.f,dpi/96.f);
            GraphicsPath folderIcon;
            folderIcon.AddLine(48,205,53,205);
            folderIcon.AddLine(53,205,56,208);
            folderIcon.AddLine(56,208,62,208);
            folderIcon.AddArc(60,208,4,4,270,90);
            folderIcon.AddArc(60,214,4,4,0,90);
            folderIcon.AddArc(46,214,4,4,90,90);
            folderIcon.AddArc(46,205,4,4,180,90);
            folderIcon.CloseFigure();
            Pen outline(colorref(Muted),1.5f);
            outline.SetLineJoin(LineJoinRound);
            g.DrawPath(&outline,&folderIcon);
            g.Restore(state);
        } else if (download || busy()) {
            const float fraction=download ? percent/100.f : (step-1.f-(step>1?1.f-ease(stepStart,0,230):0.f))/4.f;
            const int amount=static_cast<int>(362*fraction);
            roundFill(g,rect(67,212,362,6),px(3),Border,Border);
            if (amount>=6) roundFill(g,rect(67,212,amount,6),px(3),Blue,Blue);
        }
    }
    if (folder) {
        write(dc,rect(32,134,432,34),title,Text,t(L"Install location",L"Папка установки"),center);
        if (!IsWindowVisible(path))
            write(dc,rect(74,188,280,46),pathFont,Text,pathText().c_str(),row);
        const auto note=!pathError.empty()?pathError.c_str():updateUnavailable?
            t(L"Offline. This version is available to install.",L"Нет связи с сервером. Можно установить эту версию."):
            L"";
        write(dc,rect(33,243,430,43),pathFont,pathError.empty()?Muted:RGB(255,157,152),note,DT_WORDBREAK);
    } else if (failed || ready) {
        write(dc,rect(24,142,448,40),title,Text,ready?t(L"Ready to watch",L"Всё готово"):t(L"Installation stopped",L"Установка прервалась"),center);
        write(dc,rect(42,196,412,65),font,Muted,ready?
            t(L"You can also find NOVA in the Start menu.",L"В следующий раз откройте NOVA через меню «Пуск»."):
            t(L"Check disk space and folder permissions, then try again.",L"Проверьте свободное место и доступ к папке, затем повторите установку."),DT_CENTER|DT_WORDBREAK);
    } else if (page==Page::Connecting) {
        write(dc,rect(24,162,448,40),brand,Text,t(L"Checking for updates…",L"Проверяем обновления…"),center);
    } else {
        write(dc,rect(24,149,448,38),brand,Text,status().c_str(),center);
        const auto counter=download?std::to_wstring(percent)+L"%":t(L"Step ",L"Шаг ")+std::to_wstring(step)+t(L" of 4",L" из 4");
        write(dc,rect(24,233,448,24),font,Muted,counter.c_str(),center);
    }
    if (!folder || machinePath.empty()) write(dc,rect(30,292,160,44),pathFont,Muted,(L"v"+version+L"  ·  x64").c_str(),row);
}

void Setup::drawCaptionButton(Graphics &graphics, HWND button, RECT bounds) const {
    const LRESULT state = SendMessageW(button, BM_GETSTATE, 0, 0);
    const bool focused = (state & BST_FOCUS) && !(SendMessageW(button, WM_QUERYUISTATE, 0, 0) & UISF_HIDEFOCUS);
    const bool enabled = IsWindowEnabled(button) != FALSE;
    if (enabled && ((state & BST_PUSHED) || focused || hotCaption == button)) {
        roundFill(graphics, bounds, px(10), RGB(41, 45, 55), focused ? RGB(103, 131, 230) : RGB(41, 45, 55));
    }
    const REAL x = static_cast<REAL>(bounds.left + bounds.right) / 2;
    const REAL y = static_cast<REAL>(bounds.top + bounds.bottom) / 2;
    const REAL span = static_cast<REAL>(px(5));
    Pen stroke(colorref(enabled ? RGB(205, 209, 221) : RGB(71, 75, 84)), static_cast<REAL>(px(2)));
    stroke.SetStartCap(LineCapRound);
    stroke.SetEndCap(LineCapRound);
    if (button == close) {
        graphics.DrawLine(&stroke, x - span + 1, y - span + 1, x + span - 1, y + span - 1);
        graphics.DrawLine(&stroke, x - span + 1, y + span - 1, x + span - 1, y - span + 1);
    } else {
        graphics.DrawLine(&stroke, x - span, y, x + span, y);
    }
}

void Setup::paint(HDC dc) const {
    // Native controls paint their own backgrounds.
    if (IsWindowVisible(path)) {
        const auto bounds = childBounds(path, window);
        ExcludeClipRect(dc, bounds.left, bounds.top, bounds.right, bounds.bottom);
    }
    const int width = px(viewWidth), height = px(viewHeight);
    PaintBuffer buffer(dc, width, height);
    if (!buffer.previous) {
        render(dc);
        return;
    }
    render(buffer.dc);
    for (HWND button : {browse,scope,primary,cancel}) {
        if (!IsWindowVisible(button)) continue;
        auto box=childBounds(button,window);
        const int saved=SaveDC(buffer.dc);
        SetViewportOrgEx(buffer.dc,box.left,box.top,nullptr);
        DRAWITEMSTRUCT item{};
        item.hwndItem=button;
        item.CtlID=GetDlgCtrlID(button);
        item.hDC=buffer.dc;
        GetClientRect(button,&item.rcItem);
        IntersectClipRect(buffer.dc,0,0,item.rcItem.right,item.rcItem.bottom);
        if (!IsWindowEnabled(button)) item.itemState|=ODS_DISABLED;
        if (GetFocus()==button) item.itemState|=ODS_FOCUS;
        if (SendMessageW(button,WM_QUERYUISTATE,0,0)&UISF_HIDEFOCUS) item.itemState|=ODS_NOFOCUSRECT;
        if (SendMessageW(button,BM_GETSTATE,0,0)&BST_PUSHED) item.itemState|=ODS_SELECTED;
        drawButton(item);
        RestoreDC(buffer.dc,saved);
    }
    const float opacity=1.f-ease(pageStart,0,RevealTime);
    if (opacity>0) {
        Graphics g(buffer.dc);
        SolidBrush tint(Color(static_cast<BYTE>(180*opacity),16,17,23));
        g.FillRectangle(&tint,0,px(144),width,height-px(144));
    }
    BitBlt(dc, 0, 0, width, height, buffer.dc, 0, 0, SRCCOPY);
}

void Setup::drawButton(const DRAWITEMSTRUCT &info) const {
    WCHAR text[64];
    const bool main = info.CtlID == Primary;
    const bool focused = (info.itemState & ODS_FOCUS) != 0;
    const bool pushed = (info.itemState & ODS_SELECTED) != 0;
    GetWindowTextW(info.hwndItem, text, ARRAYSIZE(text));
    {
        Graphics graphics(info.hDC);
        graphics.SetSmoothingMode(SmoothingModeAntiAlias);

        const bool hover = hotCaption==info.hwndItem;
        const bool focus=focused && !(info.itemState & ODS_NOFOCUSRECT);
        const auto color=main ? (pushed?RGB(40,83,201):hover?RGB(79,137,255):RGB(55,111,235)) :
            (hover || pushed ? Border : Field);
        if (main || hover || focus || info.CtlID==Scope)
            roundFill(graphics,info.rcItem,px(info.CtlID==Browse?8:13),color,focus?RGB(145,192,255):color);
    }
    write(info.hDC,info.rcItem,info.CtlID==Browse?pathFont:label,main?Text:info.CtlID==Browse?RGB(153,188,255):Muted,
          text,DT_CENTER|DT_SINGLELINE|DT_VCENTER);
}

void Setup::showPage(Page next) {
    if (page!=next || !pageStart) {
        pageStart=nowMs();
        if (animate) SetTimer(window,Motion,10,nullptr);
    }
    page=next;
    const bool folder=page==Page::Folder;
    ShowWindow(path,folder?SW_SHOW:SW_HIDE);
    ShowWindow(browse,folder?SW_SHOW:SW_HIDE);
    ShowWindow(scope,folder&&!machinePath.empty()?SW_SHOW:SW_HIDE);
    ShowWindow(minimize,SW_SHOW);
    ShowWindow(close,SW_SHOW);
    EnableWindow(close, !busy());

    SetWindowTextW(scope, allUsers ? t(L"All users", L"Для всех") : t(L"Only me", L"Только для меня"));
    EnableWindow(primary, page != Page::Connecting);
    EnableWindow(scope, page != Page::Connecting);
    EnableWindow(browse, page != Page::Connecting);
    SetWindowTextW(primary, page == Page::Ready ? t(L"Open NOVA", L"Открыть NOVA")
                : page == Page::Failed ? t(L"Try again", L"Повторить") : t(L"Install", L"Установить"));
    const bool ready = page == Page::Ready;
    SetWindowTextW(cancel, ready ? t(L"Not now", L"Позже") : t(L"Cancel",L"Отмена"));
    const bool showAction=folder || ready || page==Page::Failed;
    ShowWindow(primary, showAction ? SW_SHOW : SW_HIDE);
    ShowWindow(cancel,showAction?SW_SHOW:SW_HIDE);
    InvalidateRect(window, nullptr, FALSE);
    if (showAction && testProfile.empty()) SetFocus(primary);
}

void Setup::chooseFolder() {
    IFileOpenDialog *dialog{};
    if (FAILED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER,
                                IID_PPV_ARGS(&dialog)))) return;
    dialog->SetOptions(FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
    dialog->SetTitle(t(L"Choose the installation folder", L"Выберите папку установки"));
    IShellItem *item{};
    if (SUCCEEDED(SHCreateItemFromParsingName(pathText().c_str(), nullptr, IID_PPV_ARGS(&item)))) {
        dialog->SetFolder(item);
        item->Release();
    }
    if (SUCCEEDED(dialog->Show(window)) && SUCCEEDED(dialog->GetResult(&item))) {
        PWSTR folder{};
        if (SUCCEEDED(item->GetDisplayName(SIGDN_FILESYSPATH, &folder))) {
            std::wstring location(folder);
            if (_wcsicmp(PathFindFileNameW(location.c_str()), product.c_str()) != 0) {
                if (location.back() != L'\\') location += L'\\';
                location += product;
            }
            SetWindowTextW(path, location.c_str());
            CoTaskMemFree(folder);
        }
        item->Release();
    }
    dialog->Release();
}

void Setup::install() {
    const std::wstring typed = pathText();
    wchar_t absolute[MAX_PATH];
    const DWORD length = GetFullPathNameW(typed.c_str(), ARRAYSIZE(absolute), absolute, nullptr);
    const bool fullPath = typed.size() > 2 && ((typed[1] == L':' && (typed[2] == L'\\' || typed[2] == L'/')) ||
                        typed.compare(0, 2, L"\\\\") == 0);
    if (!fullPath || typed.find_first_of(L"<>\"'|?*") != std::wstring::npos ||
        !length || length >= ARRAYSIZE(absolute)) {
        SetFocus(path);
        SendMessageW(path, EM_SETSEL, 0, -1);
        pathError = t(L"Enter a full path or select a folder.", L"Укажите полный путь или выберите папку.");
        InvalidateRect(window, nullptr, FALSE);
        return;
    }
    PathRemoveBackslashW(absolute);
    selectedPath = absolute;
    if (_wcsicmp(selectedPath.c_str(), defaultPath().c_str()) != 0 &&
        _wcsicmp(PathFindFileNameW(selectedPath.c_str()), product.c_str()) != 0) {
        if (selectedPath.back() != L'\\') selectedPath += L'\\';
        selectedPath += product;
    }
    launchPath = selectedPath + L"\\" + product + L".exe";
    if (launchPath.size() >= MAX_PATH) {
        SetFocus(path);
        SendMessageW(path, EM_SETSEL, 0, -1);
        pathError = t(L"Choose a shorter installation path.", L"Выберите более короткий путь установки.");
        InvalidateRect(window, nullptr, FALSE);
        return;
    }
    // Check the nearest existing directory, including custom folders on other volumes.
    wchar_t parent[MAX_PATH]{};
    lstrcpynW(parent, selectedPath.c_str(), MAX_PATH);
    while (!PathFileExistsW(parent) && !PathIsRootW(parent) && PathRemoveFileSpecW(parent)) {}
    ULARGE_INTEGER available{};
    if (!PathIsDirectoryW(parent) || (GetDiskFreeSpaceExW(parent, &available, nullptr, nullptr) &&
                                     available.QuadPart < 512ULL * 1024 * 1024)) {
        pathError = !PathIsDirectoryW(parent)
            ? t(L"Choose an available drive or folder.", L"Выберите доступный диск или папку.")
            : t(L"Free up 512 MB or choose another drive.", L"Освободите 512 МБ или выберите другой диск.");
        InvalidateRect(window, nullptr, FALSE);
        return;
    }
    if (appIsRunning(product + L".exe")) {
        pathError = t(L"Close NOVA before installing.", L"Закройте NOVA перед установкой.");
        InvalidateRect(window, nullptr, FALSE);
        return;
    }
    const std::wstring commandLine = L"\"" + installer + L"\" /S /nova-setup-ui " +
                                     (allUsers ? L"/allusers" : L"/currentuser") + L" /D=" + selectedPath;
    std::vector<wchar_t> command(commandLine.c_str(), commandLine.c_str() + commandLine.size() + 1);
    STARTUPINFOW startup{sizeof(startup)};
    PROCESS_INFORMATION child{};
    if (!CreateProcessW(installer.c_str(), command.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr,
                        &startup, &child)) {
        showPage(Page::Failed);
        return;
    }
    CloseHandle(child.hThread);
    installProcess = child.hProcess;
    step = 1;

    showPage(Page::Installing);
    SetTimer(window, Timer, 100, nullptr);
}

bool Setup::openUpdate() {
    std::wstring command = L"\"" + update.installer + L"\" /nova-fetched";
    if (!testProfile.empty()) command += L" \"" + testProfile + L"\"";
    STARTUPINFOW startup{sizeof(startup)};
    PROCESS_INFORMATION child{};
    // Hold the child until this window has released the installer mutex.
    if (!CreateProcessW(update.installer.c_str(), command.data(), nullptr, nullptr, FALSE, CREATE_SUSPENDED,
                        nullptr, nullptr, &startup, &child)) return false;
    CloseHandle(child.hProcess);
    handoffThread = child.hThread;
    result = 0;
    DestroyWindow(window);
    return true;
}

void Setup::poll() {
    if (updating()) {
        const auto stage = update.stage.load();
        if (stage == UpdateStage::Connecting || stage == UpdateStage::Downloading) {
            if (stage == UpdateStage::Downloading && page != Page::Downloading) {
                showPage(Page::Downloading);
                update.allowDownload();
            } else if (stage == UpdateStage::Downloading && IsIconic(window)) {
                update.allowDownload();
            }
            if (page == Page::Downloading) InvalidateRect(window, nullptr, FALSE);
        } else {
            KillTimer(window, Timer);
            if (stage == UpdateStage::Ready && openUpdate()) return;
            updateUnavailable = stage != UpdateStage::Current;
            showPage(Page::Folder);
        }
        return;
    }
    if (!installProcess) return;
    if (WaitForSingleObject(installProcess, 0) == WAIT_TIMEOUT) {
        return;
    }
    DWORD code = 1;
    GetExitCodeProcess(installProcess, &code);
    CloseHandle(installProcess);
    installProcess = nullptr;
    const DWORD installed = GetFileAttributesW(launchPath.c_str());
    const bool complete = code == ManualInstallComplete && installed != INVALID_FILE_ATTRIBUTES && !(installed & FILE_ATTRIBUTE_DIRECTORY);
    if (complete) step = 4;
    KillTimer(window,Timer);
    showPage(complete ? Page::Ready : Page::Failed);
}

void Setup::command(int id) {
    if (id == Browse && page == Page::Folder) chooseFolder();
    else if (id == Scope && page == Page::Folder && !machinePath.empty()) {
        allUsers = !allUsers;
        SetWindowTextW(path, defaultPath().c_str());
        showPage(Page::Folder);
        SetFocus(scope);
    } else if (id == Primary) {
        if (page == Page::Folder) install();
        else if (page == Page::Failed) showPage(Page::Folder);
        else if (page == Page::Ready) {
            result = 1;
            DestroyWindow(window);
        }
    } else if (id == Minimize) {
        ShowWindow(window, SW_MINIMIZE);
    } else if (id == Cancel || id == Close) {
        SendMessageW(window, WM_CLOSE, 0, 0);
    }
}

LRESULT CALLBACK windowProc(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
    Setup *setup = reinterpret_cast<Setup *>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_NCCREATE) {
        setup = static_cast<Setup *>(reinterpret_cast<CREATESTRUCTW *>(lParam)->lpCreateParams);
        setup->window = window;
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(setup));
    }
    if (!setup) return DefWindowProcW(window, message, wParam, lParam);
    switch (message) {
        case WM_NCCALCSIZE: return 0;
        case WM_CREATE: setup->createControls(); return 0;
        case WM_COMMAND:
            if (reinterpret_cast<HWND>(lParam) == setup->path) {
                if (HIWORD(wParam) == EN_CHANGE) setup->pathError.clear();
                InvalidateRect(window, nullptr, FALSE);
            }
            else setup->command(LOWORD(wParam));
            return 0;
        case WM_DRAWITEM: InvalidateRect(window,nullptr,FALSE); return TRUE;
        case WM_CTLCOLOREDIT:
            SetTextColor(reinterpret_cast<HDC>(wParam), Text);
            SetBkColor(reinterpret_cast<HDC>(wParam), Field);
            return reinterpret_cast<LRESULT>(setup->field);
        case WM_SETFOCUS: InvalidateRect(window, nullptr, FALSE); return 0;
        case StageMessage:
            if (setup->installProcess && setup->page == Page::Installing &&
                wParam > static_cast<WPARAM>(setup->step) && wParam <= 4 &&
                static_cast<DWORD>(lParam) == GetProcessId(setup->installProcess)) {
                setup->step = static_cast<int>(wParam);
                setup->stepStart=nowMs();
                if (setup->animate) SetTimer(window,Motion,10,nullptr);
                InvalidateRect(window, nullptr, FALSE);
            }
            return 0;
        case WM_TIMER:
            if (wParam == Timer) setup->poll();
            if (wParam == Motion) {
                if (setup->ease(setup->stepStart,0,230)>=1.f && setup->reveal()>=1.f)
                    KillTimer(window,Motion);
                if (!IsIconic(window)) {
                    InvalidateRect(window,nullptr,FALSE);
                }
            }
            return 0;
        case WM_ERASEBKGND: return 1;
        case WM_PRINTCLIENT: setup->paint(reinterpret_cast<HDC>(wParam)); return 0;
        case WM_PAINT: {
            PAINTSTRUCT paint;
            HDC dc = BeginPaint(window, &paint);
            setup->paint(dc);
            EndPaint(window, &paint);
            return 0;
        }
        case WM_NCHITTEST: {
            POINT point{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
            ScreenToClient(window, &point);
            for (HWND control : {setup->close,setup->minimize}) {
                const auto bounds=childBounds(control,window);
                if (IsWindowVisible(control) && PtInRect(&bounds,point)) return HTCLIENT;
            }

            if (point.y >= 0 && point.y < setup->px(HeaderHeight) && point.x < setup->px(setup->viewWidth - 76)) return HTCAPTION;
            break;
        }
        case WM_CLOSE:
            if (!setup->busy()) {
                setup->result = setup->page == Page::Ready ? 0 : -1;
                DestroyWindow(window);
            }
            return 0;
        case WM_DESTROY: return 0;
    }
    return DefWindowProcW(window, message, wParam, lParam);
}
} // namespace

extern "C" int WINAPI NovaShowSetup(const wchar_t *installer, const wchar_t *product, const wchar_t *userPath,
                                     const wchar_t *machinePath, int language, int allUsers,
                                     const wchar_t *logoPath, const wchar_t *version, wchar_t *launch, int launchCapacity) {
    if (launchCapacity <= 0) return -1;
    launch[0] = L'\0';
    Setup setup;
    setup.installer = installer;
    setup.product = product;
    setup.version = version;
    setup.userPath = userPath;
    setup.machinePath = machinePath;
    setup.russian = PRIMARYLANGID(static_cast<LANGID>(language)) == LANG_RUSSIAN;
    setup.allUsers = allUsers && !setup.machinePath.empty();
    setup.checkRelease = setup.product == L"NOVA";
    int argumentCount{};
    if (auto argv = CommandLineToArgvW(GetCommandLineW(), &argumentCount)) {
        for (int i = 1; i < argumentCount; ++i) {
            const std::wstring argument(argv[i]);
            if (argument == L"/nova-fetched") setup.checkRelease = false;
            if (argument.compare(0, 15, L"--test-profile=") == 0) setup.testProfile = argument;
        }
        LocalFree(argv);
    }
    setup.dpi = GetDpiForSystem();
    BOOL animation = TRUE;
    SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &animation, 0);
    setup.animate = animation != FALSE;

    const std::wstring mutexName = L"Local\\NOVA.Setup." + setup.product;
    HANDLE mutex = CreateMutexW(nullptr, FALSE, mutexName.c_str());
    if (!mutex || GetLastError() == ERROR_ALREADY_EXISTS) {
        if (mutex) CloseHandle(mutex);
        return -1;
    }
    const HRESULT com = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    ULONG_PTR gdi{};
    GdiplusStartupInput gdiInput;
    if (GdiplusStartup(&gdi, &gdiInput, nullptr) != Ok) {
        if (SUCCEEDED(com)) CoUninitialize();
        CloseHandle(mutex);
        return -1;
    }
    auto fonts = std::make_unique<PrivateFontCollection>();
    const std::wstring files(logoPath);
    const auto folder = files.substr(0,files.find_last_of(L"/\\")+1);
    if (fonts->AddFontFile((folder+L"Text.ttf").c_str())==Ok &&
        fonts->AddFontFile((folder+L"Strong.ttf").c_str())==Ok) typefaces=fonts.get();
    setup.logo = Image::FromFile(logoPath);
    WNDCLASSEXW definition{sizeof(definition)};
    definition.lpfnWndProc = windowProc;
    definition.hInstance = module;
    definition.lpszClassName = ClassName;
    definition.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    ExtractIconExW(installer, 0, &definition.hIcon, &definition.hIconSm, 1);
    RegisterClassExW(&definition);
    RECT area{};
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &area, 0);
    const int width = setup.px(setup.viewWidth), height = setup.px(setup.viewHeight);
    HWND window = CreateWindowExW(WS_EX_APPWINDOW | WS_EX_CONTROLPARENT, ClassName, L"NOVA Setup",
                                  WS_POPUP | WS_SYSMENU | WS_MINIMIZEBOX | WS_THICKFRAME,
                                  area.left + (area.right - area.left - width) / 2,
                                  area.top + (area.bottom - area.top - height) / 2,
                                  width, height, nullptr, nullptr, module, &setup);
    if (window) {
        if (definition.hIcon) SendMessageW(window, WM_SETICON, ICON_BIG, reinterpret_cast<LPARAM>(definition.hIcon));
        if (definition.hIconSm) SendMessageW(window, WM_SETICON, ICON_SMALL, reinterpret_cast<LPARAM>(definition.hIconSm));
        const DWM_WINDOW_CORNER_PREFERENCE corner = DWMWCP_ROUND;
        DwmSetWindowAttribute(window, DWMWA_WINDOW_CORNER_PREFERENCE, &corner, sizeof(corner));
        const COLORREF frame = Border;
        DwmSetWindowAttribute(window, DWMWA_BORDER_COLOR, &frame, sizeof(frame));
        HRGN region=CreateRoundRectRgn(0,0,width+1,height+1,setup.px(36),setup.px(36));
        if (region && !SetWindowRgn(window,region,FALSE)) DeleteObject(region);
        const bool testing = !setup.testProfile.empty();
        ShowWindow(window, testing ? SW_SHOWNOACTIVATE : SW_SHOW);
        if (!testing && !setup.checkRelease) SetFocus(setup.primary);
        UpdateWindow(window);
        if (setup.updating()) {
            if (setup.checkRelease) setup.update.start(version);
            SetTimer(window, Timer, 100, nullptr);
        }
        MSG message;
        while (IsWindow(window) && GetMessageW(&message, nullptr, 0, 0) > 0) {
            if (message.message == WM_KEYDOWN && message.wParam == VK_ESCAPE) {
                SendMessageW(window, WM_CLOSE, 0, 0);
            } else if (message.message == WM_KEYDOWN && message.wParam == VK_RETURN &&
                       (GetFocus() == setup.path || GetFocus() == setup.primary)) {
                setup.command(Primary);
            } else if (!IsDialogMessageW(window, &message)) {
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
    }
    if (setup.result == 1 && setup.launchPath.size() < static_cast<size_t>(launchCapacity)) {
        lstrcpynW(launch, setup.launchPath.c_str(), launchCapacity);
    }
    DeleteObject(setup.field);
    DeleteObject(setup.brand);
    DeleteObject(setup.font);
    DeleteObject(setup.title);
    DeleteObject(setup.label);
    DeleteObject(setup.pathFont);
    UnregisterClassW(ClassName, module);
    if (definition.hIcon) DestroyIcon(definition.hIcon);
    if (definition.hIconSm) DestroyIcon(definition.hIconSm);
    setup.header.reset();
    delete setup.logo;
    typefaces=nullptr;
    fonts.reset();

    GdiplusShutdown(gdi);
    if (SUCCEEDED(com)) CoUninitialize();
    CloseHandle(mutex);
    if (setup.handoffThread) {
        ResumeThread(setup.handoffThread);
        CloseHandle(setup.handoffThread);
    }
    return setup.result;
}

BOOL WINAPI DllMain(HINSTANCE instance, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) module = instance;
    return TRUE;
}
