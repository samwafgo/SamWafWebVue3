<template>
  <t-card :bordered="false">
    <div class="archive-hd">
      <div>
        <div class="archive-title">{{ t('liveIncident.archive_title') }}</div>
        <div class="archive-sub">{{ t('liveIncident.archive_sub') }}</div>
      </div>
      <div class="archive-filters">
        <t-select
          v-model="query.host_code"
          clearable
          filterable
          :placeholder="t('liveIncident.filter_site_all')"
          style="width: 200px;"
          @change="handleSearch"
        >
          <t-option v-for="h in hostOptions" :key="h.value" :value="h.value" :label="h.label" />
        </t-select>
        <t-select v-model="query.status" clearable :placeholder="t('liveIncident.col_status')" style="width: 140px;" @change="handleSearch">
          <t-option value="active" :label="t('liveIncident.filter_active')" />
          <t-option value="recovered" :label="t('liveIncident.badge_recovered')" />
          <t-option value="muted" :label="t('liveIncident.badge_muted')" />
        </t-select>
        <t-select v-model="query.category" clearable :placeholder="t('liveIncident.col_type')" style="width: 150px;" @change="handleSearch">
          <t-option value="attack" :label="t('liveIncident.filter_attack')" />
          <t-option value="traffic" :label="t('liveIncident.filter_traffic')" />
        </t-select>
        <t-button theme="primary" @click="handleSearch">{{ t('common.refresh') }}</t-button>
        <t-button variant="outline" @click="router.push({ name: 'DashboardLiveIncidentPolicy' })">
          {{ t('liveIncident.menu_policy') }}
        </t-button>
      </div>
    </div>

    <t-table
      row-key="id"
      :data="list"
      :columns="columns"
      :loading="loading"
      :pagination="pagination"
      @page-change="onPageChange"
    >
      <template #status="{ row }">
        <t-tag
          size="small"
          variant="light"
          :theme="row.status === 'active' ? (row.severity === 'warn' ? 'warning' : 'danger') : 'success'"
        >
          {{ statusText(row) }}
        </t-tag>
      </template>
      <template #summary="{ row }">
        <span v-if="row.client_ip && row.event_type !== 'distributed_attack'" style="margin-right: 6px;">
          <code>{{ row.client_ip }}</code>
          <span v-if="row.geo" style="color: var(--td-text-color-secondary);"> ({{ row.geo }})</span>
        </span>
        <span>{{ row.summary }}</span>
      </template>
      <template #started_at="{ row }">{{ fmtDateTime(row.started_at) }}</template>
      <template #duration_sec="{ row }"><b>{{ fmtDuration(row.duration_sec) }}</b></template>
      <template #notify="{ row }">
        <t-tag v-if="row.notify_recover_status" size="small" theme="success" variant="light">{{ t('liveIncident.notify_both') }}</t-tag>
        <t-tag v-else-if="row.notify_start_status" size="small" theme="primary" variant="light">{{ t('liveIncident.notify_start') }}</t-tag>
        <span v-else style="color: var(--td-text-color-placeholder);">-</span>
      </template>
      <template #op="{ row }">
        <t-button variant="text" theme="primary" size="small" @click="jumpLogs(row)">{{ t('liveIncident.btn_view_logs') }}</t-button>
      </template>
    </t-table>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { getLiveIncidentListApi } from '@/apis/liveIncident';
import { allhost } from '@/apis/host';

const router = useRouter();
const { t } = useI18n();

const loading = ref(false);
const list = ref<any[]>([]);
const hostOptions = ref<Array<{ value: string; label: string }>>([]);
const query = reactive({ pageIndex: 1, pageSize: 20, host_code: '', status: '', category: '' });
const pagination = reactive({ current: 1, pageSize: 20, total: 0 });

const columns = computed(() => [
  { colKey: 'status', title: t('liveIncident.col_status'), width: 120 },
  { colKey: 'rule_summary', title: t('liveIncident.col_type'), width: 150 },
  { colKey: 'host', title: t('liveIncident.col_site'), width: 180 },
  { colKey: 'summary', title: t('liveIncident.col_summary'), ellipsis: true },
  { colKey: 'started_at', title: t('liveIncident.col_started'), width: 170 },
  { colKey: 'duration_sec', title: t('liveIncident.col_duration'), width: 110 },
  { colKey: 'notify', title: t('liveIncident.col_notify'), width: 150 },
  { colKey: 'op', title: t('liveIncident.col_action'), width: 120 },
]);

async function loadHosts() {
  const res: any = await allhost({});
  if (res && res.code === 0 && Array.isArray(res.data)) {
    hostOptions.value = res.data.map((h: any) => ({ value: h.value, label: h.label }));
  }
}

function handleSearch() {
  query.pageIndex = 1;
  pagination.current = 1;
  fetchList();
}

function onPageChange(info: any) {
  query.pageIndex = info.current;
  query.pageSize = info.pageSize;
  pagination.current = info.current;
  pagination.pageSize = info.pageSize;
  fetchList();
}

async function fetchList() {
  loading.value = true;
  try {
    const res: any = await getLiveIncidentListApi({ ...query });
    if (res && res.code === 0 && res.data) {
      list.value = res.data.list || [];
      pagination.total = res.data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

function statusText(row: any): string {
  if (row.status === 'muted') return t('liveIncident.badge_muted');
  if (row.status === 'recovered') {
    return row.category === 'attack' ? t('liveIncident.badge_calmed') : t('liveIncident.badge_recovered');
  }
  if (row.event_type === 'distributed_attack') return t('liveIncident.badge_distributed');
  if (row.event_type === 'high_risk_attack') return t('liveIncident.badge_high_risk');
  if (row.event_type === 'traffic_spike') return t('liveIncident.badge_spike');
  return t('liveIncident.badge_sustained');
}

function fmtDateTime(unixSec: number): string {
  if (!unixSec) return '-';
  const d = new Date(unixSec * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function jumpLogs(row: any) {
  if (row.category === 'attack') {
    const q: Record<string, string> = { host_code: row.host_code || '' };
    if (row.event_type !== 'distributed_attack' && row.client_ip) q.src_ip = row.client_ip;
    router.push({ name: 'WafAttackLog', query: q }).catch(() => {});
  } else {
    router.push({ name: 'WafvisitLog', query: { host_code: row.host_code || '' } }).catch(() => {});
  }
}

onMounted(() => {
  loadHosts();
  fetchList();
});
</script>

<style scoped>
.archive-hd { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
.archive-title { font-size: 16px; font-weight: 600; }
.archive-sub { font-size: 12px; color: var(--td-text-color-secondary); margin-top: 4px; }
.archive-filters { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
