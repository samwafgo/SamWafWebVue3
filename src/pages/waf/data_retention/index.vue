<template>
  <div>
    <t-card class="list-card-container">
      <t-tabs v-model="activeTab" @change="handleTabChange">
        <!-- ==================== TAB 1: 日志库（samwaf_log） ==================== -->
        <t-tab-panel value="log" :label="logTabLabel">
          <div v-if="activeTab === 'log'" style="margin-top: 12px">
            <help-block :summary="t('page.data_retention.log_alert_message')" doc="guide/VisitLog" />

            <!-- 日志库顶部状态条 -->
            <div v-if="logStatus" class="stats-status-bar">
              <div class="stats-status-metrics">
                <t-tag theme="primary" variant="light">
                  {{ t('page.data_retention.db_engine') }}: {{ logStatus.db_engine }}
                </t-tag>
                <t-tag v-if="logStatus.file_size_mb > 0" theme="default" variant="light">
                  {{ t('page.data_retention.current_size') }}: {{ formatSizeMB(logStatus.file_size_mb) }}
                </t-tag>
                <t-tag v-if="logStatus.is_file_based && logStatus.wal_size_mb > 0" theme="default" variant="light">
                  {{ t('page.data_retention.wal_size') }}: {{ formatSizeMB(logStatus.wal_size_mb) }}
                </t-tag>
                <t-tag v-if="logStatus.is_file_based && logStatus.free_disk_mb > 0" theme="default" variant="light">
                  {{ t('page.data_retention.free_disk') }}: {{ formatSizeMB(logStatus.free_disk_mb) }}
                </t-tag>
                <t-tag theme="default" variant="light">
                  {{ t('page.data_retention.log_archive_count') }}: {{ archiveShards.length }}
                </t-tag>
                <t-tag :theme="expiredShardSummary.shards > 0 ? 'warning' : 'success'" variant="light">
                  {{ t('page.data_retention.log_expired_count') }}: {{ expiredShardSummary.shards }}
                </t-tag>

                <span v-if="logStatus.last_op_error" class="stats-last-err">
                  {{ t('page.data_retention.last_maint_failed', { err: logStatus.last_op_error }) }}
                </span>
                <span v-else-if="logStatus.last_skipped_reason" class="stats-last-warn">
                  {{ t('page.data_retention.log_last_skipped', { reason: logStatus.last_skipped_reason }) }}
                </span>
                <span v-else-if="logStatus.last_op_time" class="stats-last-info">
                  {{ t('page.data_retention.last_maint_done', { op: logStatus.last_op, time: logStatus.last_op_time }) }}
                  <template v-if="logStatus.last_op === 'cleanup'">
                    · {{
                      t('page.data_retention.log_last_cleanup_detail', {
                        shards: logStatus.last_dropped_shards || 0,
                        tables: logStatus.last_dropped_tables || 0,
                      })
                    }}
                  </template>
                  <template v-if="logStatus.last_reclaimed_mb > 0">
                    · {{ t('page.data_retention.last_maint_vacuum_detail', { mb: logStatus.last_reclaimed_mb }) }}
                  </template>
                </span>
              </div>

              <div class="stats-status-actions">
                <t-button
                  theme="warning"
                  variant="outline"
                  :loading="logStatus.maint_running && logStatus.maint_mode === 'cleanup'"
                  :disabled="logStatus.maint_running"
                  @click="handleRunLogCleanup"
                >
                  {{
                    logStatus.maint_running && logStatus.maint_mode === 'cleanup'
                      ? t('page.data_retention.running_cleanup')
                      : t('page.data_retention.log_btn_run_cleanup')
                  }}
                </t-button>
                <t-tooltip :content="logStatus.vacuum_note || ''">
                  <t-button
                    theme="primary"
                    variant="outline"
                    :loading="logStatus.maint_running && logStatus.maint_mode === 'vacuum'"
                    :disabled="logStatus.maint_running || !logStatus.supports_vacuum"
                    @click="handleVacuumLog"
                  >
                    {{
                      logStatus.maint_running && logStatus.maint_mode === 'vacuum'
                        ? t('page.data_retention.running_vacuum')
                        : t('page.data_retention.btn_vacuum')
                    }}
                  </t-button>
                </t-tooltip>
              </div>
            </div>

            <!-- 保存后存在到期分片时的引导条 -->
            <t-alert v-if="logSavedExpiredHint" theme="success" style="margin-bottom: 12px">
              <template #message>
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap">
                  <span>{{ logSavedExpiredHint }}</span>
                  <t-button size="small" theme="primary" @click="handleRunLogCleanup">
                    {{ t('page.data_retention.log_btn_run_cleanup') }}
                  </t-button>
                </div>
              </template>
            </t-alert>

            <!-- 保留策略配置（单一数据源：system_configs） -->
            <div class="log-policy-box">
              <div class="log-policy-head">
                <div>
                  <span class="log-policy-title">{{ t('page.data_retention.log_policy_title') }}</span>
                  <span v-if="logStatus" class="log-policy-sub">
                    {{
                      t('page.data_retention.log_shard_threshold', {
                        rows: logStatus.share_db_size || 1000000,
                        mb: logStatus.share_db_file_size || 1024,
                      })
                    }}
                  </span>
                </div>
                <t-button theme="primary" size="small" :loading="logPolicySaving" @click="saveLogRetentionPolicy">
                  {{ t('page.data_retention.log_btn_save_policy') }}
                </t-button>
              </div>

              <t-row :gutter="24">
                <t-col :span="6">
                  <div class="policy-field">
                    <div class="policy-field-label">
                      {{ t('page.data_retention.log_event_days_label') }}
                      <t-tag size="small" variant="light">delete_history_log_day</t-tag>
                    </div>
                    <t-input-number v-model="logPolicyForm.delete_history_log_day" :min="1" :max="3650" style="width: 180px" />
                    <div class="policy-field-help">{{ t('page.data_retention.log_event_days_help') }}</div>
                  </div>
                </t-col>
                <t-col :span="6">
                  <div class="policy-field">
                    <div class="policy-field-label">
                      {{ t('page.data_retention.log_access_days_label') }}
                      <t-tag size="small" theme="primary" variant="light">access_log_retention_days</t-tag>
                    </div>
                    <t-input-number v-model="logPolicyForm.access_log_retention_days" :min="1" :max="3650" style="width: 180px" />
                    <div class="policy-field-help">{{ t('page.data_retention.log_access_days_help') }}</div>
                  </div>
                </t-col>
              </t-row>

              <t-alert v-for="(w, idx) in logPolicyWarnings" :key="idx" theme="warning" :message="w" style="margin-top: 10px" />
            </div>

            <!-- 孤儿分区提示 -->
            <t-alert
              v-if="logStatus && logStatus.orphan_tables && logStatus.orphan_tables.length > 0"
              theme="warning"
              style="margin-bottom: 12px"
            >
              <template #message>
                <div>{{ t('page.data_retention.log_orphan_title', { count: logStatus.orphan_tables.length }) }}</div>
                <div style="margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px">
                  <t-tag
                    v-for="o in logStatus.orphan_tables"
                    :key="o.table_name"
                    size="small"
                    :theme="o.expired ? 'danger' : 'warning'"
                    variant="light"
                  >
                    {{ o.table_name }} ({{ o.period_end }})
                  </t-tag>
                </div>
              </template>
            </t-alert>

            <!-- 归档分片生命周期表 -->
            <div class="shard-table-head">
              <div>
                <span class="log-policy-title">{{ t('page.data_retention.log_shard_list_title') }}</span>
                <span class="log-policy-sub">{{ t('page.data_retention.log_shard_seq_tip') }}</span>
              </div>
              <t-button size="small" variant="outline" @click="refreshLogTab">
                {{ t('common.search') }}
              </t-button>
            </div>

            <t-table
              :columns="logShardColumns"
              :data="pagedLogShards"
              row-key="file_name"
              vertical-align="top"
              hover
              :loading="logShardsLoading"
              :pagination="logShardPagination"
              size="small"
              @page-change="onLogShardPageChange"
            >
              <template #row_index="{ rowIndex }">
                {{ (logShardPage.current - 1) * logShardPage.pageSize + rowIndex + 1 }}
              </template>

              <template #shard_ident="{ row }">
                <div>
                  <strong>{{ row._title }}</strong>
                  <div class="shard-sub-code">{{ row.file_name }}</div>
                </div>
              </template>

              <template #time_range="{ row }">
                <span v-if="row.is_current" class="muted-text">{{ t('page.data_retention.log_status_live') }}</span>
                <div v-else-if="row.start_time || row.end_time" class="shard-range">
                  <div>{{ formatTimeText(row.start_time) }}</div>
                  <div class="shard-sub-code">~ {{ formatTimeText(row.end_time) }}</div>
                </div>
                <span v-else class="muted-text">—</span>
              </template>

              <template #tiers="{ row }">
                <span v-if="row.is_current" class="muted-text">—</span>
                <t-tag v-else-if="row.missing" size="small" theme="danger" variant="light">
                  {{ t('page.visit_log.shard_missing') }}
                </t-tag>
                <span v-else-if="logStatus && logStatus.is_file_based" class="muted-text">SQLite (.db)</span>
                <span v-else-if="!row.tiers || row.tiers.length === 0" class="muted-text">—</span>
                <template v-else>
                  <t-tag
                    v-for="tier in row.tiers"
                    :key="tier"
                    size="small"
                    variant="light"
                    :theme="row._expiredTierMap[tier] ? 'danger' : tier === 'access_log' ? 'primary' : 'default'"
                    style="margin-right: 4px; margin-bottom: 2px"
                  >
                    {{ tierLabel(tier) }}{{ row._expiredTierMap[tier] ? t('page.data_retention.log_tier_will_drop') : '' }}
                  </t-tag>
                </template>
              </template>

              <template #expire_status="{ row }">
                <span v-if="row.is_current" class="muted-text">{{ t('page.data_retention.log_status_live') }}</span>
                <template v-else>
                  <t-tag size="small" :theme="row._state.theme" variant="light">
                    {{ row._state.label }}
                  </t-tag>
                  <div v-if="row._state.sub" class="shard-sub-code">
                    {{ row._state.sub }}
                  </div>
                </template>
              </template>

              <template #op="{ row }">
                <span v-if="row.is_current" class="muted-text">{{ t('page.data_retention.log_status_live') }}</span>
                <a v-else class="t-button-link" style="color: #d54941" @click="confirmDeleteLogShard(row)">
                  {{ t('common.delete') }}
                </a>
              </template>
            </t-table>
          </div>
        </t-tab-panel>

        <!-- ==================== TAB 2: 统计库（samwaf_stats） ==================== -->
        <t-tab-panel value="stats" :label="t('page.data_retention.tab_stats')">
          <div v-if="activeTab === 'stats'" style="margin-top: 12px">
            <t-row justify="space-between">
              <div class="left-operation-container">
                <t-tag theme="warning" variant="light">{{ t('page.data_retention.tip_readonly') }}</t-tag>
              </div>
              <div class="right-operation-container">
                <t-form ref="searchForm" :data="searchformData" layout="inline" :style="{ marginBottom: '8px' }">
                  <t-form-item>
                    <t-button theme="primary" @click="getList">{{ t('common.search') }}</t-button>
                  </t-form-item>
                </t-form>
              </div>
            </t-row>

            <help-block :summary="t('page.data_retention.alert_message')" doc="guide/DataRetention" />

            <!-- 统计库容量状态与大库告警 -->
            <t-alert
              v-if="statsStatus && statsStatus.large_db_warning"
              theme="warning"
              :title="t('page.data_retention.large_db_alert_title')"
              :message="statsStatus.warning_reason"
              style="margin-bottom: 12px"
            />

            <div v-if="statsStatus" class="stats-status-bar">
              <div class="stats-status-metrics">
                <t-tag theme="primary" variant="light">
                  {{ t('page.data_retention.db_engine') }}: {{ statsStatus.db_engine }}
                </t-tag>
                <t-tag :theme="statsStatus.large_db_warning ? 'warning' : 'default'" variant="light">
                  {{ t('page.data_retention.current_size') }}: {{ formatSizeMB(statsStatus.file_size_mb) }}
                </t-tag>
                <t-tag v-if="statsStatus.db_engine === 'sqlite'" theme="default" variant="light">
                  {{ t('page.data_retention.reclaimable_size') }}: {{ formatSizeMB(statsStatus.reclaimable_mb) }}
                  <span v-if="statsStatus.reclaimable_ratio > 0">({{ Math.round(statsStatus.reclaimable_ratio * 100) }}%)</span>
                </t-tag>
                <t-tag v-if="statsStatus.db_engine === 'sqlite' && statsStatus.wal_size_mb > 0" theme="default" variant="light">
                  {{ t('page.data_retention.wal_size') }}: {{ formatSizeMB(statsStatus.wal_size_mb) }}
                </t-tag>
                <t-tag v-if="statsStatus.db_engine === 'sqlite' && statsStatus.free_disk_mb > 0" theme="default" variant="light">
                  {{ t('page.data_retention.free_disk') }}: {{ formatSizeMB(statsStatus.free_disk_mb) }}
                </t-tag>
                <span v-if="statsStatus.last_op_error" class="stats-last-err">
                  {{ t('page.data_retention.last_maint_failed', { err: statsStatus.last_op_error }) }}
                </span>
                <span v-else-if="statsStatus.last_op_time" class="stats-last-info">
                  {{ t('page.data_retention.last_maint_done', { op: statsStatus.last_op, time: statsStatus.last_op_time }) }}
                  <template v-if="statsStatus.last_op === 'cleanup'">
                    · {{ t('page.data_retention.last_maint_cleanup_detail', { rows: statsStatus.last_deleted_rows }) }}
                  </template>
                  <template v-if="statsStatus.last_reclaimed_mb > 0">
                    · {{ t('page.data_retention.last_maint_vacuum_detail', { mb: statsStatus.last_reclaimed_mb }) }}
                  </template>
                </span>
              </div>
              <div class="stats-status-actions">
                <t-button
                  theme="warning"
                  variant="outline"
                  :loading="statsStatus.maint_running && statsStatus.maint_mode === 'cleanup'"
                  :disabled="statsStatus.maint_running"
                  @click="handleRunAllCleanup"
                >
                  {{
                    statsStatus.maint_running && statsStatus.maint_mode === 'cleanup'
                      ? t('page.data_retention.running_cleanup')
                      : t('page.data_retention.btn_run_cleanup')
                  }}
                </t-button>
                <t-tooltip :content="statsStatus.vacuum_note || ''">
                  <t-button
                    theme="primary"
                    variant="outline"
                    :loading="statsStatus.maint_running && statsStatus.maint_mode === 'vacuum'"
                    :disabled="statsStatus.maint_running || !statsStatus.supports_vacuum"
                    @click="handleVacuumStats"
                  >
                    {{
                      statsStatus.maint_running && statsStatus.maint_mode === 'vacuum'
                        ? t('page.data_retention.running_vacuum')
                        : t('page.data_retention.btn_vacuum')
                    }}
                  </t-button>
                </t-tooltip>
              </div>
            </div>

            <div class="table-container">
              <t-table :columns="columns" :data="data" row-key="id" vertical-align="top" hover :loading="dataLoading">
                <template #clean_enabled="{ row }">
                  <t-tag :theme="row.clean_enabled === 1 ? 'success' : 'default'" variant="light">
                    {{ row.clean_enabled === 1 ? t('page.data_retention.enabled') : t('page.data_retention.disabled') }}
                  </t-tag>
                </template>

                <template #last_clean_time="{ row }">
                  <span v-if="isZeroTime(row.last_clean_time)" class="muted-text">
                    {{ t('page.data_retention.never_cleaned') }}
                  </span>
                  <span v-else>{{ row.last_clean_time }}</span>
                </template>

                <template #op="slotProps">
                  <span style="white-space: nowrap">
                    <a class="t-button-link" @click="handleClickEdit(slotProps)">{{ t('common.edit') }}</a>
                    <a class="t-button-link" style="margin-left: 10px" @click="handleCleanTableNow(slotProps.row)">{{
                      t('page.data_retention.btn_clean_table_now')
                    }}</a>
                  </span>
                </template>
              </t-table>
            </div>
          </div>
        </t-tab-panel>
      </t-tabs>
    </t-card>

    <!-- 统计库策略编辑对话框 -->
    <t-dialog v-model:visible="editFormVisible" :header="t('common.edit')" :width="580" :footer="false">
      <t-form ref="editForm" :data="formEditData" :rules="rules" :label-width="120" @submit="onSubmitEdit">
        <t-form-item :label="t('page.data_retention.table_name')" name="table_name">
          <t-input v-model="formEditData.table_name" :style="{ width: '380px' }" disabled />
        </t-form-item>

        <t-form-item :label="t('page.data_retention.db_type')" name="db_type">
          <t-tag theme="primary" variant="light">{{ formEditData.db_type || 'stats' }}</t-tag>
        </t-form-item>

        <t-form-item :label="t('page.data_retention.retain_days')" name="retain_days">
          <t-input-number v-model="formEditData.retain_days" :style="{ width: '200px' }" :min="0" :step="1" />
          <span style="margin-left: 8px; color: var(--td-text-color-secondary)">{{ t('page.data_retention.days_unit') }}</span>
        </t-form-item>

        <t-form-item :label="t('page.data_retention.retain_rows')" name="retain_rows">
          <t-input-number v-model="formEditData.retain_rows" :style="{ width: '200px' }" :min="0" :step="10000" />
          <span style="margin-left: 8px; color: var(--td-text-color-secondary)">{{ t('page.data_retention.rows_unit') }}</span>
        </t-form-item>

        <t-form-item :label="t('page.data_retention.clean_enabled')" name="clean_enabled">
          <t-switch
            v-model="cleanEnabledBool"
            :label="[t('page.data_retention.enabled'), t('page.data_retention.disabled')]"
            @change="onCleanEnabledChange"
          />
        </t-form-item>

        <t-form-item :label="t('page.data_retention.remarks')" name="remarks">
          <t-input v-model="formEditData.remarks" :style="{ width: '380px' }" />
        </t-form-item>

        <t-form-item :label="t('page.data_retention.last_clean_time')">
          <span style="color: var(--td-text-color-secondary)">
            {{ isZeroTime(formEditData.last_clean_time) ? t('page.data_retention.never_cleaned') : formEditData.last_clean_time }}
          </span>
        </t-form-item>

        <t-form-item :label="t('page.data_retention.last_clean_rows')">
          <span style="color: var(--td-text-color-secondary)">{{ formEditData.last_clean_rows }}</span>
        </t-form-item>

        <t-form-item style="float: right">
          <t-button variant="outline" @click="onClickCloseEditBtn">{{ t('common.close') }}</t-button>
          <t-button theme="primary" type="submit">{{ t('common.confirm') }}</t-button>
        </t-form-item>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { DialogPlugin, MessagePlugin } from 'tdesign-vue-next';
import type { FormProps, PageInfo, TableProps } from 'tdesign-vue-next';

import {
  wafDataRetentionDetailApi,
  wafDataRetentionEditApi,
  wafDataRetentionListApi,
  wafDataRetentionLogRunCleanupApi,
  wafDataRetentionLogStatusApi,
  wafDataRetentionLogVacuumApi,
  wafDataRetentionRunCleanupApi,
  wafDataRetentionStatsStatusApi,
  wafDataRetentionVacuumApi,
} from '@/apis/data_retention';
import { allsharedblist, delsharedb } from '@/apis/waflog/attacklog';
import { edit_system_config_api, get_detail_by_item_api } from '@/apis/systemconfig';

const { t } = useI18n();
const route = useRoute();

const activeTab = ref<'log' | 'stats'>('log');

// ==================== 日志库 Tab 状态 ====================
const logStatus = ref<Record<string, any> | null>(null);
const wasLogMaintRunning = ref(false);
let logPollTimer: ReturnType<typeof setInterval> | null = null;
const logShards = ref<Record<string, any>[]>([]);
const logShardsLoading = ref(false);
const logPolicySaving = ref(false);
const logSavedExpiredHint = ref('');
const logPolicyItems = reactive<Record<string, any>>({});
const logPolicyForm = reactive({
  delete_history_log_day: 180,
  access_log_retention_days: 30,
});
const logShardPage = reactive({
  current: 1,
  pageSize: 10,
});

const logShardColumns = computed<TableProps['columns']>(() => [
  { title: t('page.data_retention.log_col_index'), colKey: 'row_index', width: 64, align: 'center' },
  { title: t('page.data_retention.log_col_shard'), colKey: 'shard_ident', width: 220 },
  { title: t('page.data_retention.log_col_range'), colKey: 'time_range', width: 195 },
  { title: t('page.data_retention.log_col_cnt'), colKey: 'cnt', width: 100 },
  { title: t('page.data_retention.log_col_tiers'), colKey: 'tiers', width: 220 },
  { title: t('page.data_retention.log_col_expire_status'), colKey: 'expire_status', width: 195 },
  { title: t('common.op'), colKey: 'op', width: 90 },
]);

// ==================== 统计库 Tab 状态 ====================
const INITIAL_EDIT_DATA = {
  id: '',
  table_name: '',
  retain_days: 90,
  retain_rows: 100000,
  day_field: '',
  day_field_type: '',
  row_order_field: '',
  row_order_dir: '',
  clean_enabled: 1,
  last_clean_time: '',
  last_clean_rows: 0,
  remarks: '',
};

const editFormVisible = ref(false);
const formEditData = ref<Record<string, any>>({ ...INITIAL_EDIT_DATA });
const cleanEnabledBool = ref(true);

const rules: FormProps['rules'] = {
  retain_days: [{ required: true, type: 'error', message: t('common.placeholder') + t('page.data_retention.retain_days') }],
  retain_rows: [{ required: true, type: 'error', message: t('common.placeholder') + t('page.data_retention.retain_rows') }],
};

const dataLoading = ref(false);
const data = ref<Record<string, any>[]>([]);
const statsStatus = ref<Record<string, any> | null>(null);
const wasMaintRunning = ref(false);
let pollTimer: ReturnType<typeof setInterval> | null = null;
const searchformData = reactive({});

const columns = computed<TableProps['columns']>(() => [
  { title: t('page.data_retention.table_name'), colKey: 'table_name', width: 180, ellipsis: true },
  { title: t('page.data_retention.db_type'), colKey: 'db_type', width: 85 },
  { title: t('page.data_retention.retain_days'), colKey: 'retain_days', width: 100 },
  { title: t('page.data_retention.retain_rows'), colKey: 'retain_rows', width: 110 },
  { title: t('page.data_retention.day_field'), colKey: 'day_field', width: 120, ellipsis: true },
  { title: t('page.data_retention.clean_enabled'), colKey: 'clean_enabled', width: 95 },
  { title: t('page.data_retention.last_clean_time'), colKey: 'last_clean_time', width: 175, ellipsis: true },
  { title: t('page.data_retention.last_clean_rows'), colKey: 'last_clean_rows', width: 115 },
  { title: t('page.data_retention.remarks'), colKey: 'remarks', ellipsis: true },
  { align: 'left', fixed: 'right', width: 165, colKey: 'op', title: t('common.op') },
]);

function isZeroTime(val: any): boolean {
  if (!val) return true;
  const s = String(val).trim();
  return s === '' || s.startsWith('0001-01-01') || s.startsWith('0000-00-00');
}

function formatTimeText(val: any): string {
  if (isZeroTime(val)) return '—';
  return String(val).replace('T', ' ').slice(0, 19);
}

function formatSizeMB(mb: number) {
  if (!mb || mb <= 0) return '0 MB';
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Number(mb).toFixed(2)} MB`;
}

function formatShardTitle(row: Record<string, any>): string {
  if (row.is_current) return t('page.data_retention.log_status_live');
  const pk = String(row.period_key || '');
  const name = String(row.file_name || '').replace(/\.db$/i, '');
  if (pk.length === 6) {
    const ym = `${pk.slice(0, 4)}-${pk.slice(4, 6)}`;
    const m = name.match(new RegExp(`_${pk}_(\\d+)$`));
    const seq = m ? parseInt(m[1], 10) : 1;
    return `${ym} (#${seq})`;
  }
  return name;
}

function tierLabel(tier: string): string {
  const m: Record<string, string> = {
    access_log: t('page.data_retention.log_tier_access'),
    security_event: t('page.data_retention.log_tier_event'),
    event_payload: t('page.data_retention.log_tier_payload'),
    web_logs: t('page.data_retention.log_tier_legacy'),
  };
  return m[tier] || tier;
}

function parseShardEnd(row: Record<string, any>): Date | null {
  if (row.end_time && !isZeroTime(row.end_time)) {
    const d = new Date(String(row.end_time).replace(' ', 'T'));
    if (!Number.isNaN(d.getTime())) return d;
  }
  const pk = String(row.period_key || '');
  if (/^\d{6}$/.test(pk)) {
    const y = parseInt(pk.slice(0, 4), 10);
    const m = parseInt(pk.slice(4, 6), 10);
    return new Date(y, m, 1, 0, 0, 0);
  }
  return null;
}

function isTierExpired(row: Record<string, any>, tier: string): boolean {
  const end = parseShardEnd(row);
  if (!end) return false;
  const evDays = Number(logPolicyForm.delete_history_log_day) || 0;
  const acDays = Number(logPolicyForm.access_log_retention_days) || evDays;
  const days = tier === 'access_log' ? acDays : evDays;
  if (days <= 0) return false;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return end.getTime() < cutoff.getTime();
}

function evalShardState(row: Record<string, any>) {
  const end = parseShardEnd(row);
  if (!end) {
    return { expired: false, theme: 'default' as const, label: t('page.data_retention.log_status_unknown'), sub: '' };
  }
  const evDays = Number(logPolicyForm.delete_history_log_day) || 0;
  const acDays = Number(logPolicyForm.access_log_retention_days) || evDays;
  const isFile = Boolean(logStatus.value && logStatus.value.is_file_based);
  const now = new Date();

  if (isFile) {
    const effDays = Math.max(evDays, 1);
    const expireAt = new Date(end.getTime() + effDays * 86400000);
    if (expireAt.getTime() <= now.getTime()) {
      return {
        expired: true,
        theme: 'danger' as const,
        label: t('page.data_retention.log_status_expired_all'),
        sub: t('page.data_retention.log_status_expired_all_sub'),
      };
    }
    const leftDays = Math.max(1, Math.ceil((expireAt.getTime() - now.getTime()) / 86400000));
    return {
      expired: false,
      theme: 'success' as const,
      label: t('page.data_retention.log_status_active'),
      sub: t('page.data_retention.log_status_active_sub', { date: expireAt.toISOString().slice(0, 10), days: leftDays }),
    };
  }

  const tiers: string[] =
    Array.isArray(row.tiers) && row.tiers.length > 0 ? row.tiers : ['access_log', 'security_event', 'event_payload'];
  const expiredTiers = tiers.filter((tier) => isTierExpired(row, tier));
  if (expiredTiers.length === tiers.length && tiers.length > 0) {
    return {
      expired: true,
      theme: 'danger' as const,
      label: t('page.data_retention.log_status_expired_all'),
      sub: t('page.data_retention.log_status_expired_all_sub'),
    };
  }
  if (expiredTiers.length > 0) {
    return {
      expired: true,
      theme: 'warning' as const,
      label: t('page.data_retention.log_status_expired_part'),
      sub: t('page.data_retention.log_status_expired_part_sub', {
        tiers: expiredTiers.map((tier) => tierLabel(tier)).join(' / '),
      }),
    };
  }
  const minDays = Math.max(1, Math.min(evDays || acDays, acDays || evDays));
  const expireAt = new Date(end.getTime() + minDays * 86400000);
  const leftDays = Math.max(1, Math.ceil((expireAt.getTime() - now.getTime()) / 86400000));
  return {
    expired: false,
    theme: 'success' as const,
    label: t('page.data_retention.log_status_active'),
    sub: t('page.data_retention.log_status_active_sub', { date: expireAt.toISOString().slice(0, 10), days: leftDays }),
  };
}

const archiveShards = computed(() => (logShards.value || []).filter((s) => !s.is_current));

const enrichedLogShards = computed(() => {
  const live: Record<string, any>[] = [];
  const archives: Record<string, any>[] = [];
  for (const row of logShards.value || []) {
    const tiers: string[] = Array.isArray(row.tiers) ? row.tiers : [];
    const expiredTierMap: Record<string, boolean> = {};
    for (const tier of tiers) {
      expiredTierMap[tier] = !row.is_current && isTierExpired(row, tier);
    }
    const enriched = {
      ...row,
      _title: formatShardTitle(row),
      _state: row.is_current ? { expired: false, theme: 'default', label: '', sub: '' } : evalShardState(row),
      _expiredTierMap: expiredTierMap,
    };
    if (row.is_current) live.push(enriched);
    else archives.push(enriched);
  }
  return live.concat(archives);
});

const expiredShardSummary = computed(() => {
  let shards = 0;
  for (const s of enrichedLogShards.value) {
    if (!s.is_current && s._state && s._state.expired) shards++;
  }
  return { shards };
});

const logTabLabel = computed(() => {
  const base = t('page.data_retention.tab_log');
  const cnt = expiredShardSummary.value.shards;
  return cnt > 0 ? `${base} (${cnt})` : base;
});

const logPolicyWarnings = computed(() => {
  const warns: string[] = [];
  const evDays = Number(logPolicyForm.delete_history_log_day) || 0;
  const acDays = Number(logPolicyForm.access_log_retention_days) || 0;
  if (acDays > 0 && evDays > 0 && acDays > evDays) {
    warns.push(t('page.data_retention.log_warn_access_gt_event', { access: acDays, event: evDays }));
  }
  if (logStatus.value && logStatus.value.is_file_based && evDays > 0 && acDays > 0 && evDays !== acDays) {
    warns.push(t('page.data_retention.log_warn_sqlite_diff', { days: Math.max(evDays, acDays) }));
  }
  return warns;
});

const logShardPagination = computed(() => ({
  current: logShardPage.current,
  pageSize: logShardPage.pageSize,
  total: enrichedLogShards.value.length,
  pageSizeOptions: [10, 20, 50, 100],
  showJumper: true,
}));

const pagedLogShards = computed(() => {
  const total = enrichedLogShards.value.length;
  const maxPage = Math.max(1, Math.ceil(total / logShardPage.pageSize));
  const cur = Math.min(logShardPage.current, maxPage);
  const start = (cur - 1) * logShardPage.pageSize;
  return enrichedLogShards.value.slice(start, start + logShardPage.pageSize);
});

watch(
  () => route.query.tab,
  (val) => {
    if (val === 'log' || val === 'stats') {
      activeTab.value = val;
    }
  },
);

onMounted(() => {
  const qTab = String(route.query.tab || '');
  if (qTab === 'stats' || qTab === 'log') {
    activeTab.value = qTab;
  }
  if (activeTab.value === 'stats') {
    getList();
    loadStatsStatus();
  } else {
    refreshLogTab();
    loadLogRetentionConfig();
  }
});

onBeforeUnmount(() => {
  stopPolling();
  stopLogPolling();
});

function handleTabChange(val: string | number) {
  if (val === 'log') {
    refreshLogTab();
    if (!logPolicyItems.delete_history_log_day) {
      loadLogRetentionConfig();
    }
  } else {
    getList();
    loadStatsStatus();
  }
}

function onLogShardPageChange(pageInfo: PageInfo) {
  logShardPage.current = pageInfo.current;
  logShardPage.pageSize = pageInfo.pageSize;
}

function refreshLogTab() {
  loadLogStatus();
  loadLogShards();
}

function startLogPolling() {
  if (logPollTimer) return;
  logPollTimer = setInterval(() => {
    loadLogStatus();
  }, 2000);
}

function stopLogPolling() {
  if (logPollTimer) {
    clearInterval(logPollTimer);
    logPollTimer = null;
  }
}

function loadLogStatus() {
  wafDataRetentionLogStatusApi()
    .then((res) => {
      if (res && res.code === 0 && res.data) {
        const running = Boolean(res.data.maint_running);
        logStatus.value = res.data;
        if (running) {
          wasLogMaintRunning.value = true;
          startLogPolling();
        } else {
          stopLogPolling();
          if (wasLogMaintRunning.value) {
            wasLogMaintRunning.value = false;
            logSavedExpiredHint.value = '';
            loadLogShards();
            if (res.data.last_op_error) {
              MessagePlugin.warning(res.data.last_op_error);
            } else if (res.data.last_skipped_reason) {
              MessagePlugin.warning(res.data.last_skipped_reason);
            } else {
              MessagePlugin.success(
                t('page.data_retention.last_maint_done', {
                  op: res.data.last_op,
                  time: res.data.last_op_time,
                }),
              );
            }
          }
        }
      }
    })
    .catch(() => {});
}

function loadLogShards() {
  logShardsLoading.value = true;
  allsharedblist()
    .then((res) => {
      if (res && res.code === 0) {
        logShards.value = res.data || [];
      }
    })
    .catch(() => {})
    .finally(() => {
      logShardsLoading.value = false;
    });
}

function loadLogRetentionConfig() {
  (['delete_history_log_day', 'access_log_retention_days'] as const).forEach((key) => {
    get_detail_by_item_api({ item: key })
      .then((res) => {
        if (res && res.code === 0 && res.data) {
          logPolicyItems[key] = res.data;
          const num = parseInt(String(res.data.value || '0'), 10);
          if (num > 0) {
            logPolicyForm[key] = num;
          }
        }
      })
      .catch(() => {});
  });
}

function saveLogRetentionPolicy() {
  const keys = ['delete_history_log_day', 'access_log_retention_days'] as const;
  logPolicySaving.value = true;
  const promises = keys.map((key) => {
    const item = logPolicyItems[key];
    if (!item) return Promise.resolve();
    return edit_system_config_api({
      id: item.id,
      category: item.category,
      item: item.item,
      value: String(logPolicyForm[key]),
      type: item.type,
      title: item.title,
      options: item.options || '',
    });
  });
  Promise.all(promises)
    .then(() => {
      MessagePlugin.success(t('common.save_success'));
      loadLogStatus();
      const expCnt = expiredShardSummary.value.shards;
      if (expCnt > 0) {
        logSavedExpiredHint.value = t('page.data_retention.log_saved_expired_banner', {
          event: logPolicyForm.delete_history_log_day,
          access: logPolicyForm.access_log_retention_days,
          count: expCnt,
        });
      } else {
        logSavedExpiredHint.value = '';
      }
    })
    .catch(() => {
      MessagePlugin.error(t('page.data_retention.operation_failed'));
    })
    .finally(() => {
      logPolicySaving.value = false;
    });
}

function handleRunLogCleanup() {
  const dialog = DialogPlugin.confirm({
    header: t('page.data_retention.log_confirm_cleanup_title'),
    body: t('page.data_retention.log_confirm_cleanup_desc'),
    theme: 'warning',
    onConfirm: () => {
      dialog.hide();
      wafDataRetentionLogRunCleanupApi().then((res) => {
        if (res && res.code === 0) {
          MessagePlugin.success(res.msg);
          wasLogMaintRunning.value = true;
          loadLogStatus();
          startLogPolling();
        } else {
          MessagePlugin.warning((res && res.msg) || t('page.data_retention.operation_failed'));
        }
      });
    },
  });
}

function handleVacuumLog() {
  const dialog = DialogPlugin.confirm({
    header: t('page.data_retention.confirm_vacuum_title'),
    body: t('page.data_retention.log_confirm_vacuum_desc'),
    theme: 'warning',
    onConfirm: () => {
      dialog.hide();
      wafDataRetentionLogVacuumApi().then((res) => {
        if (res && res.code === 0) {
          MessagePlugin.success(res.msg);
          wasLogMaintRunning.value = true;
          loadLogStatus();
          startLogPolling();
        } else {
          MessagePlugin.warning((res && res.msg) || t('page.data_retention.operation_failed'));
        }
      });
    },
  });
}

function confirmDeleteLogShard(row: Record<string, any>) {
  const dialog = DialogPlugin.confirm({
    header: t('page.visit_log.shard_del_title'),
    body: t('page.visit_log.shard_del_body', {
      name: formatShardTitle(row),
      raw: row.file_name,
    }),
    theme: 'warning',
    confirmBtn: { content: t('common.delete'), theme: 'danger' },
    onConfirm: () => {
      delsharedb({ file_name: row.file_name })
        .then((res) => {
          if (res && res.code === 0) {
            dialog.destroy();
            MessagePlugin.success(res.msg || t('page.visit_log.shard_del_done'));
            refreshLogTab();
          } else {
            dialog.hide();
            MessagePlugin.error((res && res.msg) || t('page.visit_log.shard_del_fail'));
          }
        })
        .catch(() => {
          dialog.hide();
          MessagePlugin.error(t('page.visit_log.shard_del_fail'));
        });
    },
  });
}

// ==================== 统计库 Tab 逻辑 ====================
function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    loadStatsStatus();
  }, 2000);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function loadStatsStatus() {
  wafDataRetentionStatsStatusApi()
    .then((res) => {
      if (res && res.code === 0 && res.data) {
        const running = Boolean(res.data.maint_running);
        statsStatus.value = res.data;
        if (running) {
          wasMaintRunning.value = true;
          startPolling();
        } else {
          stopPolling();
          if (wasMaintRunning.value) {
            wasMaintRunning.value = false;
            getList();
            if (res.data.last_op_error) {
              MessagePlugin.warning(res.data.last_op_error);
            } else {
              MessagePlugin.success(
                t('page.data_retention.last_maint_done', {
                  op: res.data.last_op,
                  time: res.data.last_op_time,
                }),
              );
            }
          }
        }
      }
    })
    .catch(() => {});
}

function handleRunAllCleanup() {
  const dialog = DialogPlugin.confirm({
    header: t('page.data_retention.confirm_run_cleanup_title'),
    body: t('page.data_retention.confirm_run_cleanup_desc'),
    theme: 'warning',
    onConfirm: () => {
      dialog.hide();
      wafDataRetentionRunCleanupApi({ table_name: '' }).then((res) => {
        if (res && res.code === 0) {
          MessagePlugin.success(res.msg);
          wasMaintRunning.value = true;
          loadStatsStatus();
          startPolling();
        } else {
          MessagePlugin.warning((res && res.msg) || t('page.data_retention.operation_failed'));
        }
      });
    },
  });
}

function handleCleanTableNow(row: Record<string, any>) {
  if (statsStatus.value && statsStatus.value.maint_running) {
    MessagePlugin.warning(t('page.data_retention.running_cleanup'));
    return;
  }
  const dialog = DialogPlugin.confirm({
    header: t('page.data_retention.confirm_clean_table_title'),
    body: t('page.data_retention.confirm_clean_table_desc', {
      table: row.table_name,
      days: row.retain_days,
      rows: row.retain_rows,
    }),
    theme: 'warning',
    onConfirm: () => {
      dialog.hide();
      wafDataRetentionRunCleanupApi({ table_name: row.table_name }).then((res) => {
        if (res && res.code === 0) {
          MessagePlugin.success(res.msg);
          wasMaintRunning.value = true;
          loadStatsStatus();
          startPolling();
        } else {
          MessagePlugin.warning((res && res.msg) || t('page.data_retention.operation_failed'));
        }
      });
    },
  });
}

function handleVacuumStats() {
  const isPG = statsStatus.value && statsStatus.value.db_engine === 'postgres';
  const dialog = DialogPlugin.confirm({
    header: t('page.data_retention.confirm_vacuum_title'),
    body: isPG ? t('page.data_retention.confirm_vacuum_pg_desc') : t('page.data_retention.confirm_vacuum_desc'),
    theme: 'warning',
    onConfirm: () => {
      dialog.hide();
      wafDataRetentionVacuumApi().then((res) => {
        if (res && res.code === 0) {
          MessagePlugin.success(res.msg);
          wasMaintRunning.value = true;
          loadStatsStatus();
          startPolling();
        } else {
          MessagePlugin.warning((res && res.msg) || t('page.data_retention.operation_failed'));
        }
      });
    },
  });
}

function getList() {
  dataLoading.value = true;
  wafDataRetentionListApi({ pageSize: 20, pageIndex: 1 })
    .then((res) => {
      if (res.code === 0) {
        data.value = res.data.list ?? [];
      }
    })
    .catch((e: Error) => {
      console.log(e);
    })
    .finally(() => {
      dataLoading.value = false;
    });
}

function handleClickEdit(e: { row: Record<string, any> }) {
  const { id } = e.row;
  editFormVisible.value = true;
  getDetail(id);
}

function getDetail(id: string | number) {
  wafDataRetentionDetailApi({ id })
    .then((res) => {
      if (res.code === 0) {
        formEditData.value = { ...res.data };
        cleanEnabledBool.value = formEditData.value.clean_enabled === 1;
      }
    })
    .catch((e: Error) => {
      console.log(e);
    });
}

function onCleanEnabledChange(val: any) {
  formEditData.value.clean_enabled = val ? 1 : 0;
}

const onSubmitEdit: FormProps['onSubmit'] = ({ firstError }) => {
  if (!firstError) {
    wafDataRetentionEditApi({ ...formEditData.value })
      .then((res) => {
        if (res.code === 0) {
          MessagePlugin.success(res.msg);
          editFormVisible.value = false;
          getList();
        } else {
          MessagePlugin.warning(res.msg);
        }
      })
      .catch((e: Error) => {
        console.log(e);
      });
  } else {
    MessagePlugin.warning(firstError);
  }
};

function onClickCloseEditBtn() {
  editFormVisible.value = false;
  formEditData.value = { ...INITIAL_EDIT_DATA };
}
</script>

<style scoped>
.left-operation-container {
  padding: 0 0 6px 0;
  margin-bottom: 16px;
}

.t-button + .t-button {
  margin-left: 8px;
}

.stats-status-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: 6px;
  background: var(--td-bg-color-secondarycontainer);
  border: 1px solid var(--td-component-border);
}

.stats-status-metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.stats-status-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stats-last-info {
  font-size: 12px;
  color: var(--td-text-color-secondary);
}

.stats-last-warn {
  font-size: 12px;
  color: var(--td-warning-color);
}

.stats-last-err {
  font-size: 12px;
  color: var(--td-error-color);
}

.log-policy-box {
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: 6px;
  background: var(--td-bg-color-secondarycontainer);
  border: 1px solid var(--td-component-border);
}

.log-policy-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.log-policy-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--td-text-color-primary);
}

.log-policy-sub {
  font-size: 12px;
  color: var(--td-text-color-secondary);
  margin-left: 10px;
}

.policy-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.policy-field-label {
  font-size: 13px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 6px;
}

.policy-field-help {
  font-size: 12px;
  color: var(--td-text-color-secondary);
  line-height: 1.5;
}

.shard-table-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.shard-sub-code {
  font-size: 12px;
  color: var(--td-text-color-secondary);
  font-family: Consolas, Menlo, monospace;
}

.muted-text {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}
</style>
