import type { ForgeConfig } from '@electron-forge/shared-types'
import { MakerDMG } from '@electron-forge/maker-dmg'
import { MakerZIP } from '@electron-forge/maker-zip'
import { MakerSquirrel } from '@electron-forge/maker-squirrel'
import { MakerDeb } from '@electron-forge/maker-deb'
import { MakerRpm } from '@electron-forge/maker-rpm'
import { VitePlugin } from '@electron-forge/plugin-vite'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { prepareResources, prepareDevelopmentMedia } from './scripts/prepare-resources.mjs'
import verifySidecar, { signMacApplication } from './scripts/verify-sidecar.mjs'

const config: ForgeConfig = {
  packagerConfig: {
    name: 'PicPress Media',
    executableName: 'picpress-media',
    appBundleId: 'com.picpress.media',
    appCategoryType: 'public.app-category.graphics-design',
    icon: resolve('build/icon'),
    // Keep the app's .vite build, but exclude npm caches.
    // Packager prunes the remaining devDependencies.
    ignore: (path) => {
      if (/^\/node_modules\/\./.test(path)) return true
      return !!path && !/^\/(?:\.vite(?:\/|$)|node_modules(?:\/|$)|third-party(?:\/|$)|package\.json$|LICENSE$)/.test(path)
    },
    asar: true,
    extraResource: [
      resolve('.forge-resources/bin'),
      resolve(process.platform === 'win32' ? 'build/icon.ico'
        : process.platform === 'darwin' ? 'build/icons/1024x1024.png' : 'build/icons/512x512.png'),
    ],
    // Rewrite native dependencies before signing the finished application.
    afterCopyExtraResources: [async ({ buildPath, platform }) => {
      const resources = platform === 'darwin'
        ? join(buildPath, 'PicPress Media.app', 'Contents', 'Resources')
        : join(buildPath, 'resources')
      await verifySidecar(resources, platform)
    }],
  },
  hooks: {
    preStart: async () => {
      await prepareDevelopmentMedia()
      execFileSync(process.execPath, ['scripts/build-go.mjs'], { stdio: 'inherit' })
    },
    prePackage: async (_config, platform, arch) => prepareResources(platform, arch),
    postPackage: async (_config, { outputPaths, platform }) => {
      for (const directory of outputPaths) {
        if (platform === 'darwin') signMacApplication(join(directory, 'PicPress Media.app'))
        execFileSync(process.execPath, ['tests/smoke/smoke-package.mjs', directory], { stdio: 'inherit' })
      }
    },
  },
  makers: [
    new MakerDMG({
      icon: resolve('build/icon.icns'),
      // @ts-expect-error appdmg accepts ULMO (macOS 10.15+), absent in electron-installer-dmg's type.
      format: 'ULMO',
    }),
    new MakerZIP({}, ['darwin']),
    new MakerSquirrel({ name: 'picpress_media', setupIcon: resolve('build/icon.ico') }),
    new MakerDeb({ options: {
      bin: 'picpress-media', icon: resolve('build/icons/512x512.png'), categories: ['Graphics'],
      depends: ['libvips42', 'libgtk-3-0', 'libnss3', 'libasound2', 'libgbm1', 'libxss1', 'libxtst6', 'xdg-utils'],
    } }),
    new MakerRpm({ options: {
      // Supported by electron-installer-redhat; not yet declared in Forge's types.
      ...{ specTemplate: resolve('build/rpm.spec.ejs') },
      bin: 'picpress-media', icon: resolve('build/icons/512x512.png'), categories: ['Graphics'],
      requires: ['vips', 'vips-heif', 'gtk3', 'nss', 'alsa-lib', 'mesa-libgbm', 'libXScrnSaver', 'libXtst', 'xdg-utils'],
    } }),
  ],
  plugins: [new VitePlugin({
    build: [
      { entry: 'electron/main/index.ts', config: 'config/vite.main.config.ts', target: 'main' },
      { entry: 'electron/preload/index.ts', config: 'config/vite.preload.config.ts', target: 'preload' },
    ],
    renderer: [{ name: 'main_window', config: 'config/vite.renderer.config.ts' }],
  })],
}

export default config
