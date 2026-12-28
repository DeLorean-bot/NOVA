# Glisse for NOVA

This directory tracks the TypeScript sources and MIT license from
[Glisse v1.0.2](https://github.com/0kzh/glisse/tree/e8839ced3d850b74c0f6be2d6a840525344b754a).
The local package is linked by npm. Run npm ci from the NOVA root. Both
Vite entry points compile the same sources and import the CSS inline.

## Local changes

- glisse-optics.ts sets the build profile. The interface and density calculation live in src/internal/nova.ts.
- src/internal/lens.ts supersamples only moving tab and segment maps.
- src/internal/segments.tsx handles the mouse delay, pointer capture, cancellation, interrupted slides and the stable label layer.
- src/internal/spring.ts respects the application motion setting.
- src/index.ts references the inline CSS declaration for type checking.

Keep the optical layer below the actual controls. Avoid generating filtered
text when the application provides stationary labels. The stock upstream
lens renderer is retained for use in other profiles.

## Updating

Compare src with the pinned upstream tree before merging a later release.
Keep the local profile types and gesture changes. Review the upstream
lens CSS selectors, refresh the license copies and run the following
from the project root.

    npm run check
    npx tsc --noEmit -p android/web
    npm test
    node scripts/verify-optics.cjs <path-to-packaged-NOVA.exe>
    node scripts/profile-scroll.cjs <path-to-packaged-NOVA.exe>

Also build the Android app and test touch drag, cancellation, compact mode
and both themes in WebView. The source folder is a Gradle input.
