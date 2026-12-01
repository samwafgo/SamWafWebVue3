import axios from 'axios';
import request from '@/utils/request';
import { decryptIncoming, resetSecSession } from '@/utils/seccrypto';

const base = '/configbackup';

export interface GroupMeta {
  id: string;
  title: string;
  sensitive: boolean;
}

export interface ModuleSummary {
  key: string;
  group: string;
  name: string;
  sensitive: boolean;
  presets: string[];
  count: number;
}

export interface ExcludedCategory {
  title: string;
  summary: string;
  reason: string;
  table_count: number;
}

export interface SnapshotInfo {
  file_name: string;
  created_at: string;
  size_bytes: number;
  note: string;
  module_count: number;
  total_rows: number;
  samwaf_version: string;
}

export interface ConfigBackupSummary {
  samwaf_version: string;
  groups: GroupMeta[];
  modules: ModuleSummary[];
  excluded_categories: ExcludedCategory[];
  snapshots: SnapshotInfo[];
}

export function getConfigBackupSummaryApi() {
  return request<ConfigBackupSummary>({
    url: `${base}/summary`,
    method: 'get',
    background: true,
  });
}

export async function exportConfigBackupApi(
  data: {
    modules: string[];
    include_secrets: boolean;
    passphrase: string;
    note: string;
  },
  retried = false,
): Promise<{ blob: Blob; fileName: string }> {
  let body: unknown;
  const fileName = `samwaf_backup_${formatNowStamp()}.samwafconfig`;
  try {
    body = await request({
      url: `${base}/export`,
      method: 'post',
      data,
      responseType: 'blob',
      timeout: 120000,
      headers: {
        Accept: 'application/octet-stream, application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
  } catch (error) {
    if (!axios.isAxiosError(error) || !(error.response?.data instanceof Blob)) {
      throw error;
    }
    body = error.response.data;
  }

  if (body instanceof Blob && !body.type.toLowerCase().includes('application/json')) {
    const headText = await body.slice(0, 2).text();
    if (!headText.startsWith('{')) {
      return { blob: body, fileName };
    }
  }

  if (body instanceof Blob) {
    const blobBody = body;
    try {
      body = JSON.parse(await blobBody.text());
    } catch {
      return { blob: blobBody, fileName };
    }
  }

  const resp = (body && typeof body === 'object' ? body : {}) as { code?: number; msg?: string; data?: unknown };
  if (resp.code === -5 && !retried) {
    resetSecSession();
    return exportConfigBackupApi(data, true);
  }
  if (typeof resp.data === 'string' && resp.data) {
    try {
      resp.data = JSON.parse(decryptIncoming(resp.data));
    } catch {
      // keep msg
    }
  }
  const err: Error & { apiCode?: number } = new Error(resp.msg || '导出配置备份失败');
  err.apiCode = resp.code;
  throw err;
}

export function inspectConfigBackupApi(file: File) {
  const form = new FormData();
  form.append('file', file);
  return request<any>({
    url: `${base}/inspect`,
    method: 'post',
    data: form,
    timeout: 60000,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function previewConfigBackupUploadApi(file: File, passphrase: string) {
  const form = new FormData();
  form.append('file', file);
  form.append('passphrase', passphrase);
  return request<any>({
    url: `${base}/preview`,
    method: 'post',
    data: form,
    timeout: 120000,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function rePreviewConfigBackupApi(data: {
  preview_token: string;
  modules: string[];
  mode: string;
  conflict_policy: string;
}) {
  return request<any>({
    url: `${base}/preview`,
    method: 'post',
    data,
    timeout: 60000,
  });
}

export function applyConfigBackupApi(data: {
  preview_token: string;
  modules: string[];
  mode: string;
  conflict_policy: string;
  confirm: boolean;
}) {
  return request<any>({
    url: `${base}/apply`,
    method: 'post',
    data,
    timeout: 180000,
  });
}

export function rollbackConfigBackupApi(data: { file_name: string; confirm: boolean }) {
  return request<any>({
    url: `${base}/rollback`,
    method: 'post',
    data,
    timeout: 180000,
  });
}

export function deleteConfigBackupSnapshotApi(file_name: string) {
  return request<any>({
    url: `${base}/snapshot/delete`,
    method: 'post',
    data: { file_name },
  });
}

function formatNowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
