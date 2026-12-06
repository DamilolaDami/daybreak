import { describe, expect, it } from 'vitest';
import { BUILD_UPLOAD_STEP } from '@daybreak/contracts';
import { buildUploadPlan } from './build-upload-plan';

describe('buildUploadPlan', () => {
  it('pins the commit and only targets test tracks', () => {
    const plan = buildUploadPlan({
      appId: 'app',
      appName: 'Tally',
      store: 'google_play',
      build: {
        argv: ['./gradlew', 'bundleRelease'],
        cwd: 'android',
        timeoutMinutes: 45,
        artifact: 'android/app/build/outputs/bundle/release',
        copyFiles: ['android/key.properties'],
      },
      commit: { sha: 'b'.repeat(40), branch: 'main', subject: 'Add dark mode' },
      notes: 'Dark mode',
    });
    expect(plan).toMatchObject({
      kind: 'build_upload',
      title: 'Build Tally and upload to Google Play internal testing',
    });
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toMatchObject({
      kind: BUILD_UPLOAD_STEP,
      title: 'Build main @ bbbbbbb and upload to Google Play internal testing',
      input: { store: 'google_play', commit: 'b'.repeat(40), notes: 'Dark mode' },
    });
    expect(plan.steps[0]?.detail).toContain('copies android/key.properties');
  });
});
