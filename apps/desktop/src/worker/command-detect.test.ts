import { describe, expect, it } from 'vitest';
import { fastlaneLanes, suggestCommands } from './command-detect';

const FASTFILE = `default_platform(:ios)

platform :ios do
  desc "Push a new beta build to TestFlight"
  lane :beta do
    build_app(scheme: "Runner")
  end
  private_lane :helper do
  end
end

lane :screenshots do
end
`;

describe('suggestCommands', () => {
  it('finds checks and lanes in a Flutter repo with Android, iOS and fastlane', async () => {
    const files = [
      'pubspec.yaml',
      'lib/main.dart',
      'test/cart_test.dart',
      'android/gradlew',
      'android/app/build.gradle',
      'ios/Runner.xcworkspace/contents.xcworkspacedata',
      'ios/Runner.xcodeproj/project.pbxproj',
      'ios/Runner.xcodeproj/project.xcworkspace/contents.xcworkspacedata',
      'ios/fastlane/Fastfile',
      'ios/Gemfile',
      'node_modules/x/package.json',
    ];
    const content: Record<string, string> = {
      'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n',
      'ios/fastlane/Fastfile': FASTFILE,
    };
    const s = await suggestCommands(files, async (p) => content[p] ?? null);
    const summary = s.map((c) => `${c.mode} ${c.cwd || '.'} ${c.argv.join(' ')}`);
    expect(summary).toEqual([
      'auto . flutter analyze',
      'auto . flutter test',
      'auto android ./gradlew lint',
      'auto android ./gradlew test',
      'ask android ./gradlew assembleDebug',
      'auto ios xcodebuild -list -workspace Runner.xcworkspace',
      'ask ios bundle exec fastlane ios beta',
      'ask ios bundle exec fastlane screenshots',
    ]);
  });

  it('uses the lockfile’s package manager for package.json scripts, and dart without flutter', async () => {
    const s = await suggestCommands(
      ['package.json', 'pnpm-lock.yaml', 'tool/pubspec.yaml'],
      async (p) =>
        p === 'package.json'
          ? JSON.stringify({ scripts: { lint: 'eslint .', build: 'tsc', test: 'vitest' } })
          : 'name: tool\n',
    );
    expect(s.map((c) => c.argv.join(' '))).toEqual([
      'dart analyze',
      'pnpm run lint',
      'pnpm run test',
    ]);
    expect(s[0]?.cwd).toBe('tool');
  });

  it('ignores broken package.json and suggests nothing for an empty repo', async () => {
    expect(await suggestCommands(['package.json'], async () => '{oops')).toEqual([]);
    expect(await suggestCommands([], async () => null)).toEqual([]);
  });
});

it('reads public fastlane lanes with their platform', () => {
  expect(fastlaneLanes(FASTFILE)).toEqual([['ios', 'beta'], ['screenshots']]);
});
