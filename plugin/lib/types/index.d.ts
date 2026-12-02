import type { Context } from '@deepseek-ai/cordis';
import { type EraConfig } from './config.ts';
export { CONFIG_NS, Config, type EraConfig, type GeneratorKind, type TargetConfig, type TargetKind, type TopologyMode, } from './config.ts';
export { EraSettingsStore, SettingsError } from './settings.ts';
import type { EraSettings, GeneratorSettings, SettingsPatch, TargetConfig as TargetConfigWire, TargetTestReport } from './wire.ts';
export { isLoopbackHostname, isTrustedApiRequest } from './trust-fence.ts';
/** Plugin identity for cordis.yml rows. */
export declare const name = "dsh-era";
/** Services required before mounting: the web server that carries `/era/api`. */
export declare const inject: string[];
/** The effective target list of a row config: the configured one, or one built from the legacy fields. */
export declare function effectiveTargets(config: EraConfig): TargetConfigWire[];
/** The first store content: whatever the row config says (the one-time migration off YAML). */
export declare function migrateConfig(config: EraConfig): EraSettings;
/**
 * The worker environment of one run: generator config and, for a model, the key. The key comes
 * from the store (the user's explicit choice) or from the named environment variable.
 */
export declare function buildRunEnv(generator: GeneratorSettings, envKey: (name: string) => string | undefined, isLocal: boolean, defaultScriptedDir?: string): Record<string, string>;
export declare function apply(ctx: Context, config: EraConfig): void;
/** The server-side install script, for anything that needs to show or ship it. */
export declare function installScript(): string;
export type { SettingsPatch, TargetTestReport };
