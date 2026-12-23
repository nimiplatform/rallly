import { installNimiElectronRuntimeBridge } from '@nimiplatform/kit/shell/electron/preload-cjs';
import { contextBridge, ipcRenderer } from 'electron';

installNimiElectronRuntimeBridge({ contextBridge, ipcRenderer });

contextBridge.exposeInMainWorld('ralllyNimiHost', {
  connect: (payload: { serverUrl: string; apiKey: string }) =>
    ipcRenderer.invoke('rallly:connect', payload),
  disconnect: () => ipcRenderer.invoke('rallly:disconnect'),
  getConnection: () => ipcRenderer.invoke('rallly:get-connection'),
  getReconnectHint: () => ipcRenderer.invoke('rallly:get-reconnect-hint'),
  openExternal: (url: string) => ipcRenderer.invoke('rallly:open-external', { url }),
  testConnection: (payload: { serverUrl: string; apiKey: string }) =>
    ipcRenderer.invoke('rallly:test-connection', payload),
});
