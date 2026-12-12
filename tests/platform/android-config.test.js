// @vitest-environment node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readText = (relPath) => fs.readFileSync(path.join(root, relPath), 'utf8');

describe('Cross-platform Windows & Android configuration contract', () => {
  it('configures Capacitor for Android with webDir=dist, appId=com.studyhelper.app, and https scheme', () => {
    const configPath = path.join(root, 'capacitor.config.json');
    expect(fs.existsSync(configPath)).toBe(true);
    const config = JSON.parse(readText('capacitor.config.json'));

    expect(config.appId).toBe('com.studyhelper.app');
    expect(config.appName).toBe('StudyHelper');
    expect(config.webDir).toBe('dist');
    expect(config.server?.androidScheme).toBe('https');
  });

  it('declares INTERNET permission in AndroidManifest.xml', () => {
    const manifestPath = path.join(root, 'android/app/src/main/AndroidManifest.xml');
    expect(fs.existsSync(manifestPath)).toBe(true);
    const manifest = readText('android/app/src/main/AndroidManifest.xml');

    expect(manifest).toContain('android.permission.INTERNET');
  });

  it('excludes iOS/macOS/Linux desktop tooling and keeps android/ out of Electron packaging', () => {
    expect(fs.existsSync(path.join(root, 'ios'))).toBe(false);

    const pkg = JSON.parse(readText('package.json'));
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(allDeps['@capacitor/core']).toBeTruthy();
    expect(allDeps['@capacitor/cli']).toBeTruthy();
    expect(allDeps['@capacitor/android']).toBeTruthy();
    expect(allDeps['@capacitor/ios']).toBeUndefined();

    expect(pkg.build.files).toContain('!android/**');
    expect(pkg.build.files).toContain('!electron/MyApp/**');
    expect(pkg.build.files).toContain('!node_modules/**/*');
  });

  it('configures GitHub Actions for Windows & Android ONLY using GitHub Secrets with zero hardcoded keys', () => {
    const workflowRel = '.github/workflows/build-windows-android.yml';
    expect(fs.existsSync(path.join(root, workflowRel))).toBe(true);
    const workflow = readText(workflowRel);

    expect(workflow).toContain('build-android:');
    expect(workflow).toContain('build-windows:');
    expect(workflow).toContain('StudyHelper-Android.apk');
    expect(workflow).toContain('StudyHelper-Windows.zip');
    expect(workflow).toContain('secrets.VITE_OPENROUTER_API_KEY');
    expect(workflow).toContain('secrets.VITE_OPENROUTER_BACKUP_API_KEY');

    // No macOS, iOS, or Linux desktop build targets
    expect(workflow).not.toMatch(/macos-latest|@capacitor\/ios|xcodebuild|--mac|--linux|AppImage|\.dmg|\.deb/iu);

    // Zero hardcoded secret literals
    expect(workflow).not.toMatch(/sk-or-v1-[A-Za-z0-9_-]{20,}/u);
    expect(workflow).not.toMatch(/AQ\.[A-Za-z0-9_-]{20,}/u);
  });
});
