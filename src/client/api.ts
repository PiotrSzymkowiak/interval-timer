import type { ApiResponse, PresetStore, WorkoutConfig } from '../shared/types.ts';

export async function fetchConfig(): Promise<PresetStore> {
  const response = await fetch('/api/config');
  if (!response.ok) {
    throw new Error('Could not load saved presets from server.');
  }
  return (await response.json()) as PresetStore;
}

export async function savePreset(name: string, config: WorkoutConfig): Promise<ApiResponse> {
  const response = await fetch('/api/config/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, config })
  });
  return (await response.json()) as ApiResponse;
}

export async function setActivePreset(name: string): Promise<ApiResponse> {
  const response = await fetch('/api/config/active', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  return (await response.json()) as ApiResponse;
}

export async function renamePreset(oldName: string, newName: string): Promise<ApiResponse> {
  const response = await fetch(`/api/config/presets/${encodeURIComponent(oldName)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newName })
  });
  return (await response.json()) as ApiResponse;
}

export async function deletePreset(name: string): Promise<ApiResponse> {
  const response = await fetch(`/api/config/presets/${encodeURIComponent(name)}`, {
    method: 'DELETE'
  });
  return (await response.json()) as ApiResponse;
}
