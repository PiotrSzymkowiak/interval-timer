import type { ApiResponse, WorkoutConfig, WorkoutStore } from '../shared/types.ts';

export async function fetchConfig(): Promise<WorkoutStore> {
  const response = await fetch('/api/config');
  if (!response.ok) {
    throw new Error('Could not load saved workouts from server.');
  }
  return (await response.json()) as WorkoutStore;
}

export async function saveWorkout(name: string, config: WorkoutConfig): Promise<ApiResponse> {
  const response = await fetch('/api/config/workouts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, config })
  });
  return (await response.json()) as ApiResponse;
}

export async function setActiveWorkout(name: string): Promise<ApiResponse> {
  const response = await fetch('/api/config/active', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  return (await response.json()) as ApiResponse;
}

export async function renameWorkout(oldName: string, newName: string): Promise<ApiResponse> {
  const response = await fetch(`/api/config/workouts/${encodeURIComponent(oldName)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newName })
  });
  return (await response.json()) as ApiResponse;
}

export async function deleteWorkout(name: string): Promise<ApiResponse> {
  const response = await fetch(`/api/config/workouts/${encodeURIComponent(name)}`, {
    method: 'DELETE'
  });
  return (await response.json()) as ApiResponse;
}
