import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { WorkflowTool } from './workflow-tools';

const engine = Platform.OS === 'android'
  ? requireOptionalNativeModule<{
      prepare(): Promise<void>;
      choose(tools: WorkflowTool[]): Promise<string | null>;
    }>('FairBillOrchestrator')
  : null;

export function prepareDeviceOrchestrator() {
  void engine?.prepare().catch(() => undefined);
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
