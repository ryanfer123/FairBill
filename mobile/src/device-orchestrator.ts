import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { WorkflowTool } from './workflow-tools';

export type ModelSetupState = {
  state: 'checking' | 'downloading' | 'verifying' | 'ready' | 'metered' | 'timeout' | 'network_error'
    | 'storage_error' | 'integrity_error' | 'setup_error' | 'unsupported';
  downloaded: number;
  total: number;
};

const unavailable: ModelSetupState = { state: 'unsupported', downloaded: 0, total: 2_290_860_128 };

const engine = Platform.OS === 'android'
  ? requireOptionalNativeModule<{
      modelStatus(): Promise<ModelSetupState>;
      prepareModel(allowMetered: boolean): Promise<ModelSetupState>;
      choose(tools: WorkflowTool[]): Promise<string | null>;
    }>('FairBillOrchestrator')
  : null;

export function deviceModelStatus() {
  return engine?.modelStatus?.() ?? Promise.resolve(unavailable);
}

export function prepareDeviceModel(allowMetered: boolean) {
  return engine?.prepareModel?.(allowMetered) ?? Promise.resolve(unavailable);
}

export async function chooseDeviceTool(tools: WorkflowTool[], deadlineMs = 8000): Promise<WorkflowTool | undefined> {
  if (!engine || tools.length < 2 || tools.length > 4) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const chosen = await Promise.race([
      engine.choose(tools),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), deadlineMs); }),
    ]);
    return tools.find(tool => tool === chosen);
  } catch {
    return undefined;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
