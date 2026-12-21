<template>
  <div class="live-incident-root">
    <!-- 全站右边缘常驻入口（可在系统参数 live_incident_dock_enable 关闭） -->
    <div v-if="dockEnabled" class="edge-dock">
      <div class="edge-hover-card">
        <template v-if="activeList.length > 0">
          <div class="edge-hover-title">
            <span>{{ t('liveIncident.dock_hover_active', { count: activeList.length }) }}</span>
            <span class="edge-hover-link" @click="openDrawer">{{ t('liveIncident.dock_hover_expand') }} ›</span>
          </div>
          <div
            v-for="item in activeList.slice(0, 3)"
            :key="item.id"
            :class="['edge-hover-item', { warn: item.severity === 'warn' }]"
            @click="openDrawer"
          >
            <div class="edge-hover-site">{{ item.host }} · {{ eventBadgeText(item) }}</div>
            <div class="edge-hover-meta">
              <template v-if="item.category === 'attack'">
                {{ formatIPWithGeo(item) }} · {{ t('liveIncident.lbl_hits', { count: item.hit_count }) }} · {{ fmtDuration(calcElapsed(item)) }}
              </template>
              <template v-else>
                QPS {{ item.qps_current }} · {{ item.bw_current_mbps }} MB/s · {{ fmtDuration(calcElapsed(item)) }}
              </template>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="edge-hover-title">
            <span>{{ t('liveIncident.dock_calm_title') }}</span>
            <span style="color: var(--td-success-color);">● OK</span>
          </div>
          <div class="edge-hover-calm-desc">{{ t('liveIncident.dock_calm_desc') }}</div>
        </template>
      </div>

      <button
        type="button"
        :class="['edge-dock-btn', { calm: activeList.length === 0, warn: activeList.length > 0 && !hasDanger }]"
        @click="openDrawer"
      >
        <span :class="['pulse-dot', activeList.length === 0 ? 'ok' : hasDanger ? 'danger' : 'warn']" />
        <span class="edge-dock-count">
          {{ activeList.length > 0 ? activeList.length : t('liveIncident.dock_calm') }}
        </span>
        <span class="edge-dock-label">{{ t('liveIncident.dock_label') }}</span>
      </button>
    </div>

    <!-- 右侧滑出抽屉 -->
    <t-drawer v-model:visible="drawerVisible" size="480px" :footer="false" :header="false">
      <div class="drawer-shell">
        <div class="drawer-hd">
          <div class="drawer-title-wrap">
            <span class="drawer-title">{{ t('liveIncident.drawer_title') }}</span>
            <span class="ws-pill">● {{ t('liveIncident.ws_live') }}</span>
          </div>
          <div class="drawer-hd-actions">
            <t-button size="small" variant="outline" @click="goPolicy">{{ t('liveIncident.btn_policy') }}</t-button>
            <t-button size="small" variant="text" shape="square" @click="drawerVisible = false">✕</t-button>
          </div>
        </div>

        <div class="drawer-filters">
          <div class="filter-tabs">
            <button
              v-for="tab in filterTabs"
              :key="tab.value"
              type="button"
              :class="['filter-tab', { active: activeFilter === tab.value }]"
              @click="activeFilter = tab.value"
            >
              {{ tab.label }}
            </button>
          </div>
          <div class="filter-row-2">
            <t-select
              v-model="selectedHostCode"
              size="small"
              filterable
              clearable
              :placeholder="t('liveIncident.filter_site_all')"
              style="flex: 1;"
            >
              <t-option v-for="h in hostOptions" :key="h.value" :value="h.value" :label="h.label" />
            </t-select>
            <span class="dedup-hint">{{ t('liveIncident.dedup_hint') }}</span>
          </div>
        </div>

        <div class="drawer-body">
          <template v-if="filteredActive.length > 0">
            <div class="section-label">
              <span>{{ t('liveIncident.sec_active') }}</span>
              <span>{{ filteredActive.length }}</span>
            </div>
            <div
              v-for="item in filteredActive"
              :key="item.id"
              :class="['event-card', item.severity === 'warn' ? 'warn' : 'danger']"
            >
              <div class="ev-head">
                <div class="ev-tags">
                  <t-tag size="small" :theme="item.severity === 'warn' ? 'warning' : 'danger'" variant="light">
                    ● {{ eventBadgeText(item) }}
                  </t-tag>
                  <t-tag v-if="item.rule_summary" size="small" theme="default" variant="light">
                    {{ item.rule_summary }}
                  </t-tag>
                  <t-tag
                    v-if="item.category === 'attack' && item.event_type !== 'distributed_attack' && getIPBlockState(item.host_code, item.client_ip)"
                    size="small"
                    theme="success"
                    variant="light"
                  >
                    ✓ {{ ipBlockStateLabel(getIPBlockState(item.host_code, item.client_ip)) }}
                  </t-tag>
                </div>
                <span class="ev-timer">
                  {{ t('liveIncident.duration_ongoing', { time: fmtDuration(calcElapsed(item)) }) }}
                </span>
              </div>

              <template v-if="item.category === 'attack'">
                <div class="ev-title">
                  <span class="ev-site">{{ item.host }}</span> · <code>{{ item.client_ip }}</code>
                  <span v-if="item.geo && item.event_type !== 'distributed_attack'" class="ev-geo">({{ item.geo }})</span>
                </div>
                <div class="ev-meta">
                  <div>
                    <template v-if="item.event_type !== 'distributed_attack'">
                      {{ t('liveIncident.lbl_source') }}: {{ item.geo || '-' }} ·
                    </template>
                    {{ t('liveIncident.lbl_started') }} {{ fmtTime(item.started_at) }}
                  </div>
                  <div>
                    <b style="color: var(--td-error-color);">{{ t('liveIncident.lbl_hits', { count: item.hit_count }) }}</b> ·
                    {{ t('liveIncident.lbl_rate', { cur: item.current_rate, peak: item.peak_rate }) }}
                  </div>
                </div>
              </template>

              <template v-else>
                <div class="ev-title">
                  <span class="ev-site">{{ item.host }}</span> · {{ item.rule_summary || t('liveIncident.badge_spike') }}
                </div>
                <div class="dual-metric">
                  <div class="metric-box">
                    <div class="metric-box-lbl">{{ t('liveIncident.lbl_qps_cur') }}</div>
                    <div class="metric-box-val">{{ item.qps_current }} <small>req/s</small></div>
                    <div class="metric-box-sub">{{ t('liveIncident.lbl_base_peak', { base: item.qps_baseline, peak: item.qps_peak }) }}</div>
                  </div>
                  <div class="metric-box">
                    <div class="metric-box-lbl">{{ t('liveIncident.lbl_bw_cur') }}</div>
                    <div class="metric-box-val">{{ item.bw_current_mbps }} <small>MB/s</small></div>
                    <div class="metric-box-sub">{{ t('liveIncident.lbl_base_peak', { base: item.bw_baseline_mbps, peak: item.bw_peak_mbps }) }}</div>
                  </div>
                </div>
                <div class="attr-bar-wrap">
                  <div class="attr-bar-head">
                    <span>{{ t('liveIncident.lbl_attr', { normal: item.normal_pct }) }}</span>
                    <span style="color: var(--td-error-color);">{{ t('liveIncident.lbl_attr_attack', { attack: item.attack_pct }) }}</span>
                  </div>
                  <div class="attr-bar">
                    <div class="attr-normal" :style="{ width: `${item.normal_pct}%` }" />
                    <div class="attr-attack" :style="{ width: `${item.attack_pct}%` }" />
                  </div>
                </div>
              </template>

              <div class="ev-actions">
                <div class="ev-actions-left">
                  <t-button
                    v-if="item.category === 'attack' && item.event_type !== 'distributed_attack' && item.client_ip"
                    size="small"
                    theme="danger"
                    variant="outline"
                    :disabled="bannedIds[item.id]"
                    @click="openBanDialog(item)"
                  >
                    {{ bannedIds[item.id] ? t('liveIncident.btn_banned') : t('liveIncident.btn_ban_ip') }}
                  </t-button>
                  <t-button
                    v-if="item.event_type === 'distributed_attack'"
                    size="small"
                    theme="danger"
                    variant="outline"
                    @click="openDistDialog(item)"
                  >
                    {{ t('liveIncident.btn_dist_top_ips') }}
                  </t-button>
                  <t-button
                    v-if="item.event_type === 'distributed_attack'"
                    size="small"
                    theme="warning"
                    variant="outline"
                    @click="jumpToCC(item)"
                  >
                    {{ t('liveIncident.btn_dist_cc') }}
                  </t-button>
                  <t-button size="small" variant="outline" @click="jumpToLogs(item)">
                    {{ t('liveIncident.btn_view_logs') }}
                  </t-button>
                  <t-button size="small" variant="text" @click="handleMute(item)">
                    {{ t('liveIncident.btn_mute') }}
                  </t-button>
                </div>
                <span class="notify-status" @click="openDetail(item)">{{ notifySummaryText(item) }} ›</span>
              </div>
            </div>
          </template>
          <div v-else-if="activeFilter === 'all' || activeFilter === 'active'" class="empty-calm-box">
            <div class="empty-calm-title">{{ t('liveIncident.empty_active_title') }}</div>
            <div class="empty-calm-desc">{{ t('liveIncident.empty_active_desc') }}</div>
          </div>

          <div class="section-label mt">
            <span>{{ t('liveIncident.sec_recovered') }}</span>
            <span>{{ filteredRecent.length }}</span>
          </div>
          <template v-if="filteredRecent.length > 0">
            <div v-for="item in filteredRecent" :key="item.id" class="event-card recovered">
              <div class="ev-head">
                <div class="ev-tags">
                  <t-tag size="small" theme="success" variant="light">✓ {{ eventBadgeText(item) }}</t-tag>
                  <t-tag v-if="item.rule_summary" size="small" theme="default" variant="light">{{ item.rule_summary }}</t-tag>
                  <t-tag
                    v-if="item.category === 'attack' && item.event_type !== 'distributed_attack' && getIPBlockState(item.host_code, item.client_ip)"
                    size="small"
                    theme="success"
                    variant="light"
                  >
                    ✓ {{ ipBlockStateLabel(getIPBlockState(item.host_code, item.client_ip)) }}
                  </t-tag>
                </div>
                <span class="ev-timer">{{ t('liveIncident.duration_total', { time: fmtDuration(item.duration_sec) }) }}</span>
              </div>
              <div class="ev-title">
                <span class="ev-site">{{ item.host }}</span>
                <span v-if="item.client_ip">
                  · <code>{{ item.client_ip }}</code>
                  <span v-if="item.geo && item.event_type !== 'distributed_attack'" class="ev-geo">({{ item.geo }})</span>
                </span>
              </div>
              <div class="recover-timeline">
                <span>{{ fmtTime(item.started_at) }} → {{ fmtTime(item.recovered_at || item.last_seen_at) }}</span>
                <b>{{ t('liveIncident.duration_total', { time: fmtDuration(item.duration_sec) }) }}</b>
              </div>
              <div class="ev-meta">{{ item.summary }}</div>
              <div class="ev-actions">
                <div class="ev-actions-left">
                  <t-button
                    v-if="item.category === 'attack' && item.event_type !== 'distributed_attack' && item.client_ip"
                    size="small"
                    theme="danger"
                    variant="outline"
                    :disabled="bannedIds[item.id]"
                    @click="openBanDialog(item)"
                  >
                    {{ bannedIds[item.id] ? t('liveIncident.btn_banned') : t('liveIncident.btn_ban_ip_after') }}
                  </t-button>
                  <t-button v-if="item.event_type === 'distributed_attack'" size="small" variant="outline" @click="openDistDialog(item)">
                    {{ t('liveIncident.btn_dist_top_ips') }}
                  </t-button>
                  <t-button size="small" variant="outline" @click="jumpToLogs(item)">
                    {{ t('liveIncident.btn_view_logs') }}
                  </t-button>
                </div>
                <span class="notify-status" @click="openDetail(item)">{{ notifySummaryText(item) }} ›</span>
              </div>
            </div>
          </template>
          <div v-else class="empty-recent-text">{{ t('liveIncident.empty_recent') }}</div>
        </div>

        <div class="drawer-ft">
          <span>{{ t('liveIncident.filter_active') }}: {{ activeList.length }}</span>
          <t-button variant="text" theme="primary" size="small" @click="goArchive">
            {{ t('liveIncident.btn_archive') }} →
          </t-button>
        </div>
      </div>
    </t-drawer>

    <!-- 一键封禁 IP 弹窗 -->
    <t-dialog
      v-model:visible="banDialogVisible"
      :header="t('liveIncident.ban_dialog_title')"
      :confirm-btn="t('liveIncident.ban_confirm')"
      width="560px"
      @confirm="confirmBanIP"
    >
      <div v-if="banTarget">
        <div class="ban-info-box">
          <div class="ban-info-row">
            <span>{{ t('liveIncident.ban_ip_label') }}:</span>
            <b style="color: var(--td-error-color);">{{ formatIPWithGeo(banTarget) }}</b>
          </div>
          <div class="ban-info-row">
            <span>{{ t('liveIncident.ban_site_label') }}:</span>
            <b>{{ banTarget.host }}</b>
          </div>
        </div>
        <div style="margin-top: 12px;">
          <div class="ban-field-lbl">{{ t('liveIncident.ban_layer_label') }}</div>
          <div class="layer-cards">
            <div :class="['layer-card', { active: banLayer === 'waf' }]" @click="banLayer = 'waf'">
              <div class="layer-card-hd">
                <span>{{ banLayer === 'waf' ? '●' : '○' }}</span>
                <b>{{ t('liveIncident.ban_layer_waf') }}</b>
              </div>
              <div class="layer-card-desc">{{ t('liveIncident.ban_layer_waf_desc') }}</div>
            </div>
            <div
              :class="['layer-card', 'fw', { active: banLayer === 'firewall', disabled: !fwSupported }]"
              @click="fwSupported && (banLayer = 'firewall')"
            >
              <div class="layer-card-hd">
                <span>{{ banLayer === 'firewall' ? '●' : '○' }}</span>
                <b>{{ t('liveIncident.ban_layer_fw') }}</b>
              </div>
              <div class="layer-card-desc">
                {{ fwSupported ? t('liveIncident.ban_layer_fw_desc') : (fwReason || t('liveIncident.ban_layer_fw_unsupported')) }}
              </div>
            </div>
          </div>
          <t-alert v-if="banLayer === 'firewall'" theme="warning" :message="t('liveIncident.ban_layer_fw_warn')" style="margin-top: 10px;" />
        </div>
        <div v-if="banLayer === 'firewall'" style="margin-top: 12px;">
          <div class="ban-field-lbl">{{ t('liveIncident.ban_expire_label') }}</div>
          <t-radio-group v-model="banExpireSec" variant="default-filled" size="small">
            <t-radio-button :value="3600">{{ t('liveIncident.ban_expire_1h') }}</t-radio-button>
            <t-radio-button :value="86400">{{ t('liveIncident.ban_expire_24h') }}</t-radio-button>
            <t-radio-button :value="604800">{{ t('liveIncident.ban_expire_7d') }}</t-radio-button>
            <t-radio-button :value="0">{{ t('liveIncident.ban_expire_forever') }}</t-radio-button>
          </t-radio-group>
        </div>
        <div style="margin-top: 12px;">
          <div class="ban-field-lbl">{{ t('liveIncident.ban_reason_label') }}</div>
          <t-input v-model="banRemarks" />
        </div>
      </div>
    </t-dialog>

    <!-- 多 IP 分布式攻击 Top 10 弹窗 -->
    <t-dialog v-model:visible="distDialogVisible" :header="t('liveIncident.dist_dialog_title')" :footer="false" width="660px">
      <div v-if="distTarget">
        <t-alert theme="info" :message="t('liveIncident.dist_dialog_tip')" style="margin-bottom: 12px;" />
        <div v-if="distTopIPs.length > 0">
          <div class="dist-toolbar">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <t-radio-group v-model="distBatchLayer" variant="default-filled" size="small">
                <t-radio-button value="waf">{{ t('liveIncident.dist_batch_layer_waf') }}</t-radio-button>
                <t-radio-button value="firewall" :disabled="!fwSupported">{{ t('liveIncident.dist_batch_layer_fw') }}</t-radio-button>
              </t-radio-group>
              <t-button
                size="small"
                theme="danger"
                :variant="distBatchLayer === 'firewall' ? 'base' : 'outline'"
                :disabled="selectedDistIPs.length === 0 || (distBatchLayer === 'firewall' && !fwSupported)"
                @click="batchBanDist(distBatchLayer)"
              >
                {{
                  distBatchLayer === 'firewall'
                    ? t('liveIncident.dist_batch_fw', { count: selectedDistIPs.length })
                    : t('liveIncident.dist_batch_waf', { count: selectedDistIPs.length })
                }}
              </t-button>
            </div>
            <t-button size="small" theme="warning" variant="outline" @click="jumpToCC(distTarget)">
              {{ t('liveIncident.btn_dist_cc') }} →
            </t-button>
          </div>
          <t-table
            row-key="ip"
            size="small"
            :data="distTopIPs"
            :columns="distColumns"
            :selected-row-keys="selectedDistIPs"
            @select-change="(keys: any) => (selectedDistIPs = keys as string[])"
          >
            <template #block_state="{ row }">
              <t-tag v-if="getIPBlockState(distTarget.host_code, row.ip)" size="small" theme="success" variant="light">
                ✓ {{ ipBlockStateLabel(getIPBlockState(distTarget.host_code, row.ip)) }}
              </t-tag>
              <span v-else style="color: var(--td-text-color-placeholder); font-size: 12px;">
                {{ t('liveIncident.status_unbanned') }}
              </span>
            </template>
          </t-table>
          <t-alert v-if="distBatchLayer === 'firewall'" theme="warning" :message="t('liveIncident.ban_layer_fw_warn')" style="margin-top: 10px;" />
        </div>
        <div v-else class="empty-recent-text" style="padding: 18px 0;">{{ t('liveIncident.dist_empty_ips') }}</div>
      </div>
    </t-dialog>

    <!-- 生命周期详情弹窗 -->
    <t-dialog
      v-model:visible="detailDialogVisible"
      :header="t('liveIncident.detail_title')"
      :cancel-btn="null"
      :confirm-btn="t('common.close')"
      @confirm="detailDialogVisible = false"
    >
      <div v-if="detailTarget">
        <div style="margin-bottom: 10px;">
          <b>{{ detailTarget.host }}</b>
          <span v-if="detailTarget.client_ip"> · <code>{{ formatIPWithGeo(detailTarget) }}</code></span>
        </div>
        <div style="color: var(--td-text-color-secondary); margin-bottom: 14px;">{{ detailTarget.summary }}</div>
        <div class="timeline-list">
          <div class="tl-item">
            <b>{{ fmtTime(detailTarget.started_at) }} · {{ t('liveIncident.detail_start_step') }}</b>
            <p>{{ t('liveIncident.detail_start_desc') }}</p>
          </div>
          <div class="tl-item">
            <b>{{ t('liveIncident.detail_notify_start') }}</b>
            <p>{{ detailTarget.notify_start_status || t('liveIncident.notify_none') }}</p>
          </div>
          <div v-if="detailTarget.status !== 'active'" class="tl-item">
            <b>{{ fmtTime(detailTarget.recovered_at || detailTarget.last_seen_at) }} · {{ t('liveIncident.detail_recover_step', { time: fmtDuration(detailTarget.duration_sec) }) }}</b>
            <p>{{ t('liveIncident.detail_recover_desc') }}</p>
          </div>
          <div v-if="detailTarget.status !== 'active'" class="tl-item">
            <b>{{ t('liveIncident.detail_notify_recover') }}</b>
            <p>{{ detailTarget.notify_recover_status || t('liveIncident.notify_none') }}</p>
          </div>
          <div v-else class="tl-item">
            <b style="color: var(--td-error-color);">{{ t('liveIncident.duration_ongoing', { time: fmtDuration(calcElapsed(detailTarget)) }) }}</b>
            <p>{{ t('liveIncident.detail_ongoing_desc') }}</p>
          </div>
        </div>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MessagePlugin } from 'tdesign-vue-next';
import bus from '@/utils/bus';
import { getLiveIncidentActiveApi, muteLiveIncidentApi } from '@/apis/liveIncident';
import { wafIPBlockAddApi, wafIPBlockListApi } from '@/apis/ipblock';
import {
  wafFirewallIPBlockAddApi,
  wafFirewallIPBlockBatchAddApi,
  wafFirewallIPBlockCapabilityApi,
  wafFirewallIPBlockListApi,
} from '@/apis/firewall_ipblock';
import { allhost } from '@/apis/host';

const router = useRouter();
const { t } = useI18n();

const dockEnabled = ref(true);
const drawerVisible = ref(false);
const activeList = ref<any[]>([]);
const recentList = ref<any[]>([]);
const activeFilter = ref('all');
const selectedHostCode = ref('');
const hostOptions = ref<Array<{ value: string; label: string }>>([]);
const nowSec = ref(Math.floor(Date.now() / 1000));

const bannedIds = reactive<Record<string, boolean>>({});
const wafBlockedMap = reactive<Record<string, boolean>>({});
const fwBlockedMap = reactive<Record<string, boolean>>({});

const banDialogVisible = ref(false);
const banTarget = ref<any>(null);
const banRemarks = ref('');
const banLayer = ref<'waf' | 'firewall'>('waf');
const banExpireSec = ref(86400);
const fwSupported = ref(true);
const fwReason = ref('');

const distDialogVisible = ref(false);
const distTarget = ref<any>(null);
const distBatchLayer = ref<'waf' | 'firewall'>('waf');
const distTopIPs = ref<Array<{ ip: string; geo: string; hits: number }>>([]);
const selectedDistIPs = ref<string[]>([]);

const detailDialogVisible = ref(false);
const detailTarget = ref<any>(null);

let tickTimer: any = null;
let pollTimer: any = null;

const hasDanger = computed(() => activeList.value.some((e) => e.severity === 'danger'));

const filterTabs = computed(() => [
  { value: 'all', label: `${t('liveIncident.filter_all')} (${activeList.value.length + recentList.value.length})` },
  { value: 'active', label: `${t('liveIncident.filter_active')} (${activeList.value.length})` },
  { value: 'attack', label: t('liveIncident.filter_attack') },
  { value: 'traffic', label: t('liveIncident.filter_traffic') },
]);

const distColumns = computed(() => [
  { colKey: 'row-select', type: 'multiple', width: 46 },
  { colKey: 'ip', title: t('liveIncident.dist_col_ip') },
  { colKey: 'geo', title: t('liveIncident.dist_col_geo'), width: 110 },
  { colKey: 'hits', title: t('liveIncident.dist_col_hits'), width: 88 },
  { colKey: 'block_state', title: t('liveIncident.dist_col_status'), width: 140 },
]);

function matchFilter(item: any, isActive: boolean): boolean {
  if (selectedHostCode.value && item.host_code !== selectedHostCode.value) return false;
  if (activeFilter.value === 'active' && !isActive) return false;
  if (activeFilter.value === 'attack' && item.category !== 'attack') return false;
  if (activeFilter.value === 'traffic' && item.category !== 'traffic') return false;
  return true;
}

const filteredActive = computed(() => activeList.value.filter((e) => matchFilter(e, true)));
const filteredRecent = computed(() => (activeFilter.value === 'active' ? [] : recentList.value.filter((e) => matchFilter(e, false))));

async function fetchActive() {
  try {
    const res: any = await getLiveIncidentActiveApi({ hours: 24 });
    if (res && res.code === 0 && res.data) {
      activeList.value = Array.isArray(res.data.active) ? res.data.active : [];
      recentList.value = Array.isArray(res.data.recent) ? res.data.recent : [];
      if (typeof res.data.dock_enabled === 'boolean') {
        dockEnabled.value = res.data.dock_enabled;
        if (!dockEnabled.value) drawerVisible.value = false;
      }
    }
  } catch (e) {
    // ignore
  }
}

async function loadHosts() {
  try {
    const res: any = await allhost({});
    if (res && res.code === 0 && Array.isArray(res.data)) {
      hostOptions.value = res.data.map((h: any) => ({ value: h.value, label: h.label }));
    }
  } catch (e) {
    // ignore
  }
}

async function loadWafBlockedSet(hostCode: string) {
  if (!hostCode) return;
  try {
    const res: any = await wafIPBlockListApi({ host_code: hostCode, pageIndex: 1, pageSize: 500 });
    if (res && res.code === 0 && res.data && Array.isArray(res.data.list)) {
      res.data.list.forEach((row: any) => {
        if (row && row.ip && row.is_enable !== 0) wafBlockedMap[`${hostCode}|${row.ip}`] = true;
      });
    }
  } catch (e) {
    // ignore
  }
}

async function loadFirewallBlockedSet() {
  try {
    const res: any = await wafFirewallIPBlockListApi({ pageIndex: 1, pageSize: 500 });
    if (res && res.code === 0 && res.data && Array.isArray(res.data.list)) {
      res.data.list.forEach((row: any) => {
        if (row && row.ip && row.status !== 'disabled' && row.status !== 'expired') fwBlockedMap[row.ip] = true;
      });
    }
  } catch (e) {
    // ignore
  }
}

async function refreshAllBlockStates(extraHostCode?: string) {
  const hostSet = new Set<string>();
  if (extraHostCode) hostSet.add(extraHostCode);
  [...activeList.value, ...recentList.value].forEach((it: any) => {
    if (it && it.category === 'attack' && it.host_code) hostSet.add(it.host_code);
  });
  await Promise.all([loadFirewallBlockedSet(), ...Array.from(hostSet).map((hc) => loadWafBlockedSet(hc))]);
}

function getIPBlockState(hostCode: string, ip: string): '' | 'waf' | 'fw' | 'both' {
  if (!ip) return '';
  const inWaf = Boolean(hostCode && wafBlockedMap[`${hostCode}|${ip}`]);
  const inFw = Boolean(fwBlockedMap[ip]);
  if (inWaf && inFw) return 'both';
  if (inFw) return 'fw';
  if (inWaf) return 'waf';
  return '';
}

function ipBlockStateLabel(state: '' | 'waf' | 'fw' | 'both'): string {
  if (state === 'both') return t('liveIncident.status_in_both');
  if (state === 'fw') return t('liveIncident.status_in_fw');
  if (state === 'waf') return t('liveIncident.status_in_waf');
  return t('liveIncident.status_unbanned');
}

function openDrawer() {
  drawerVisible.value = true;
  loadHosts();
  fetchActive().then(() => refreshAllBlockStates());
}

function onWsUpdate(payload: any) {
  if (!payload) {
    fetchActive();
    return;
  }
  if (payload.action === 'dock_toggle' && typeof payload.dock_enabled === 'boolean') {
    dockEnabled.value = payload.dock_enabled;
    if (!dockEnabled.value) drawerVisible.value = false;
    return;
  }
  if (!payload.incident) {
    fetchActive();
    return;
  }
  const inc = payload.incident;
  const action = payload.action;
  if (action === 'start' || action === 'update') {
    const idx = activeList.value.findIndex((x) => x.id === inc.id || x.event_key === inc.event_key);
    if (idx >= 0) activeList.value.splice(idx, 1, inc);
    else activeList.value.unshift(inc);
  } else if (action === 'recover' || action === 'mute') {
    activeList.value = activeList.value.filter((x) => x.id !== inc.id && x.event_key !== inc.event_key);
    recentList.value = [inc, ...recentList.value.filter((x) => x.id !== inc.id)].slice(0, 50);
  }
}

function calcElapsed(item: any): number {
  if (!item || !item.started_at) return 0;
  return Math.max(0, nowSec.value - Number(item.started_at));
}

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function fmtTime(unixSec: number): string {
  if (!unixSec) return '-';
  const d = new Date(unixSec * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function formatIPWithGeo(item: any): string {
  if (!item || !item.client_ip) return '-';
  if (item.event_type === 'distributed_attack') return item.client_ip;
  return item.geo ? `${item.client_ip} (${item.geo})` : item.client_ip;
}

function eventBadgeText(item: any): string {
  if (item.status === 'muted') return t('liveIncident.badge_muted');
  if (item.status === 'recovered') {
    return item.category === 'attack' ? t('liveIncident.badge_calmed') : t('liveIncident.badge_recovered');
  }
  if (item.event_type === 'distributed_attack') return t('liveIncident.badge_distributed');
  if (item.event_type === 'high_risk_attack') return t('liveIncident.badge_high_risk');
  if (item.event_type === 'traffic_spike') return t('liveIncident.badge_spike');
  return t('liveIncident.badge_sustained');
}

function notifySummaryText(item: any): string {
  if (item.notify_recover_status) return t('liveIncident.notify_both');
  if (item.notify_start_status) return t('liveIncident.notify_start');
  return t('liveIncident.notify_none');
}

async function checkFirewallCapability() {
  try {
    const res: any = await wafFirewallIPBlockCapabilityApi({});
    if (res && res.code === 0 && res.data) {
      fwSupported.value = Boolean(res.data.supported ?? res.data.available ?? true);
      fwReason.value = res.data.reason || res.data.message || '';
    }
  } catch (e) {
    fwSupported.value = false;
  }
}

function openBanDialog(item: any) {
  banTarget.value = item;
  banLayer.value = 'waf';
  banExpireSec.value = 86400;
  banRemarks.value = `LiveIncident: ${item.rule_summary || item.event_type}`;
  checkFirewallCapability();
  banDialogVisible.value = true;
}

async function confirmBanIP() {
  if (!banTarget.value) return;
  try {
    let res: any;
    if (banLayer.value === 'firewall') {
      const expireTime = banExpireSec.value > 0 ? Math.floor(Date.now() / 1000) + banExpireSec.value : 0;
      res = await wafFirewallIPBlockAddApi({
        ip: banTarget.value.client_ip,
        reason: banRemarks.value,
        block_type: expireTime > 0 ? 'temp' : 'manual',
        expire_time: expireTime,
        remarks: banRemarks.value,
      });
    } else {
      res = await wafIPBlockAddApi({
        host_code: banTarget.value.host_code,
        ip: banTarget.value.client_ip,
        remarks: banRemarks.value,
        is_enable: 1,
      });
    }
    if (res && res.code === 0) {
      bannedIds[banTarget.value.id] = true;
      if (banLayer.value === 'firewall') fwBlockedMap[banTarget.value.client_ip] = true;
      else wafBlockedMap[`${banTarget.value.host_code}|${banTarget.value.client_ip}`] = true;
      MessagePlugin.success(t(banLayer.value === 'firewall' ? 'liveIncident.ban_fw_success' : 'liveIncident.ban_success', { ip: banTarget.value.client_ip }));
      banDialogVisible.value = false;
    } else {
      MessagePlugin.error((res && res.msg) || 'Error');
    }
  } catch (e: any) {
    MessagePlugin.error(e?.message || 'Error');
  }
}

function openDistDialog(item: any) {
  distTarget.value = item;
  distBatchLayer.value = 'waf';
  selectedDistIPs.value = [];
  let parsed: Array<{ ip: string; geo: string; hits: number }> = [];
  try {
    const raw = JSON.parse(item.top_ips_json || '[]');
    if (Array.isArray(raw)) {
      parsed = raw.map((x: any) => ({ ip: String(x.ip || ''), geo: String(x.geo || '-'), hits: Number(x.hits || 0) }));
    }
  } catch (e) {
    parsed = [];
  }
  distTopIPs.value = parsed;
  checkFirewallCapability();
  refreshAllBlockStates(item.host_code);
  distDialogVisible.value = true;
}

async function batchBanDist(layer: 'waf' | 'firewall') {
  if (!distTarget.value || selectedDistIPs.value.length === 0) return;
  const reason = `LiveIncident Distributed: ${distTarget.value.rule_summary || distTarget.value.host}`;
  try {
    if (layer === 'firewall') {
      const res: any = await wafFirewallIPBlockBatchAddApi({
        ips: selectedDistIPs.value,
        reason,
        block_type: 'manual',
        remarks: reason,
      });
      if (res && res.code === 0) {
        selectedDistIPs.value.forEach((ip) => (fwBlockedMap[ip] = true));
        MessagePlugin.success(t('liveIncident.dist_batch_success', { ok: selectedDistIPs.value.length }));
        selectedDistIPs.value = [];
      } else {
        MessagePlugin.error((res && res.msg) || 'Error');
      }
    } else {
      let okCount = 0;
      let existCount = 0;
      let lastErr = '';
      for (const ip of selectedDistIPs.value) {
        const r: any = await wafIPBlockAddApi({
          host_code: distTarget.value.host_code,
          ip,
          remarks: reason,
          is_enable: 1,
        });
        if (r && r.code === 0) {
          okCount++;
          wafBlockedMap[`${distTarget.value.host_code}|${ip}`] = true;
        } else if (r && typeof r.msg === 'string' && (r.msg.includes('已经存在') || r.msg.includes('已存在') || r.msg.toLowerCase().includes('exist'))) {
          existCount++;
          wafBlockedMap[`${distTarget.value.host_code}|${ip}`] = true;
        } else {
          lastErr = (r && r.msg) || 'Error';
        }
      }
      if (okCount > 0 && existCount > 0) MessagePlugin.success(t('liveIncident.dist_batch_partial', { ok: okCount, exist: existCount }));
      else if (okCount > 0) MessagePlugin.success(t('liveIncident.dist_batch_success', { ok: okCount }));
      else if (existCount > 0) MessagePlugin.info(t('liveIncident.dist_batch_all_exist', { exist: existCount }));
      else MessagePlugin.error(t('liveIncident.dist_batch_fail', { msg: lastErr || 'Error' }));
      selectedDistIPs.value = [];
    }
  } catch (e: any) {
    MessagePlugin.error(e?.message || 'Error');
  }
}

async function handleMute(item: any) {
  const res: any = await muteLiveIncidentApi(item.id);
  if (res && res.code === 0) {
    MessagePlugin.success(t('liveIncident.mute_success'));
    fetchActive();
  }
}

function openDetail(item: any) {
  detailTarget.value = item;
  detailDialogVisible.value = true;
}

function jumpToLogs(item: any) {
  drawerVisible.value = false;
  if (item.category === 'attack') {
    const query: Record<string, string> = { host_code: item.host_code || '' };
    if (item.event_type !== 'distributed_attack' && item.client_ip) query.src_ip = item.client_ip;
    router.push({ name: 'WafAttackLog', query }).catch(() => {});
  } else {
    router.push({ name: 'WafvisitLog', query: { host_code: item.host_code || '' } }).catch(() => {});
  }
}

function jumpToCC(item: any) {
  distDialogVisible.value = false;
  drawerVisible.value = false;
  router.push({ name: 'WafAntiCCList', query: { host_code: item.host_code || '' } }).catch(() => {});
}

function goArchive() {
  drawerVisible.value = false;
  router.push({ name: 'DashboardLiveIncident' }).catch(() => {});
}

function goPolicy() {
  drawerVisible.value = false;
  router.push({ name: 'DashboardLiveIncidentPolicy' }).catch(() => {});
}

onMounted(() => {
  fetchActive();
  bus.on('live-incident-update', onWsUpdate);
  tickTimer = setInterval(() => {
    nowSec.value = Math.floor(Date.now() / 1000);
  }, 1000);
  pollTimer = setInterval(() => {
    fetchActive();
  }, 30000);
});

onBeforeUnmount(() => {
  bus.off('live-incident-update', onWsUpdate);
  if (tickTimer) clearInterval(tickTimer);
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<style scoped>
.edge-dock { position: fixed; right: 0; top: 34%; z-index: 950; display: flex; align-items: center; }
.edge-dock-btn { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 9px; border-radius: 10px 0 0 10px; cursor: pointer; border: 1px solid #ffd8d2; border-right: none; background: var(--td-bg-color-container, #fff); box-shadow: -4px 4px 18px rgba(213, 73, 65, 0.18); transition: all 0.2s; }
.edge-dock-btn:hover { padding-right: 13px; }
.edge-dock-btn.warn { border-color: #ffd9c2; box-shadow: -4px 4px 18px rgba(227, 115, 24, 0.18); }
.edge-dock-btn.calm { border-color: var(--td-component-border, #e7e7e7); box-shadow: -3px 3px 12px rgba(0, 0, 0, 0.08); }
.edge-dock-label { writing-mode: vertical-rl; letter-spacing: 2px; font-size: 12px; font-weight: 600; color: var(--td-text-color-primary); }
.edge-dock-count { min-width: 20px; height: 20px; border-radius: 10px; background: var(--td-error-color, #d54941); color: #fff; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; padding: 0 5px; }
.edge-dock-btn.warn .edge-dock-count { background: var(--td-warning-color, #e37318); }
.edge-dock-btn.calm .edge-dock-count { background: var(--td-success-color-1, #e3f9e9); color: var(--td-success-color, #2ba471); font-size: 10px; }
.pulse-dot { width: 9px; height: 9px; border-radius: 50%; }
.pulse-dot.danger { background: var(--td-error-color, #d54941); }
.pulse-dot.warn { background: var(--td-warning-color, #e37318); }
.pulse-dot.ok { background: var(--td-success-color, #2ba471); }
.edge-hover-card { position: absolute; right: 46px; top: 0; width: 280px; background: var(--td-bg-color-container, #fff); border: 1px solid var(--td-component-border, #e7e7e7); border-radius: 8px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14); padding: 12px; opacity: 0; pointer-events: none; transform: translateX(8px); transition: all 0.18s ease; }
.edge-dock:hover .edge-hover-card { opacity: 1; pointer-events: auto; transform: translateX(0); }
.edge-hover-title { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; margin-bottom: 8px; }
.edge-hover-link { color: var(--td-brand-color); cursor: pointer; }
.edge-hover-item { font-size: 11.5px; padding: 6px 8px; border-radius: 4px; background: var(--td-bg-color-secondarycontainer, #f7f8fa); border-left: 3px solid var(--td-error-color, #d54941); margin-bottom: 6px; cursor: pointer; }
.edge-hover-item.warn { border-left-color: var(--td-warning-color, #e37318); }
.edge-hover-site { font-weight: 600; }
.edge-hover-meta, .edge-hover-calm-desc { color: var(--td-text-color-secondary); margin-top: 2px; line-height: 1.45; font-size: 11.5px; }
.drawer-shell { display: flex; flex-direction: column; height: 100%; background: var(--td-bg-color-page, #f5f6fa); }
.drawer-hd { background: var(--td-bg-color-container, #fff); padding: 14px 16px; border-bottom: 1px solid var(--td-component-border, #e7e7e7); display: flex; align-items: center; justify-content: space-between; }
.drawer-title-wrap { display: flex; align-items: center; gap: 8px; }
.drawer-title { font-size: 15px; font-weight: 700; }
.ws-pill { font-size: 11px; color: var(--td-success-color, #2ba471); background: var(--td-success-color-1, #e3f9e9); padding: 2px 7px; border-radius: 10px; }
.drawer-hd-actions { display: flex; gap: 6px; }
.drawer-filters { background: var(--td-bg-color-container, #fff); padding: 10px 16px; border-bottom: 1px solid var(--td-component-border, #e7e7e7); display: flex; flex-direction: column; gap: 8px; }
.filter-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.filter-tab { padding: 3px 10px; border-radius: 14px; font-size: 12px; cursor: pointer; border: 1px solid var(--td-component-border, #e7e7e7); background: transparent; color: var(--td-text-color-secondary); }
.filter-tab.active { background: var(--td-brand-color, #0052d9); border-color: var(--td-brand-color, #0052d9); color: #fff; }
.filter-row-2 { display: flex; align-items: center; gap: 8px; }
.dedup-hint { font-size: 11px; color: var(--td-text-color-placeholder); white-space: nowrap; }
.drawer-body { flex: 1; overflow-y: auto; padding: 14px 16px; }
.section-label { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; color: var(--td-text-color-secondary); margin: 4px 0 10px; }
.section-label.mt { margin-top: 16px; }
.event-card { background: var(--td-bg-color-container, #fff); border-radius: 8px; border: 1px solid var(--td-component-border, #e7e7e7); border-left: 4px solid var(--td-error-color, #d54941); padding: 12px 14px; margin-bottom: 10px; }
.event-card.warn { border-left-color: var(--td-warning-color, #e37318); }
.event-card.recovered { border-left-color: var(--td-success-color, #2ba471); }
.ev-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 6px; }
.ev-tags { display: flex; gap: 4px; flex-wrap: wrap; }
.ev-timer { font-size: 11.5px; font-weight: 600; color: var(--td-text-color-secondary); white-space: nowrap; }
.ev-title { font-size: 13.5px; font-weight: 600; margin-bottom: 6px; }
.ev-site { color: var(--td-brand-color, #0052d9); }
.ev-geo { font-size: 11.5px; font-weight: 400; color: var(--td-text-color-secondary); margin-left: 4px; }
.ev-meta { font-size: 12px; color: var(--td-text-color-secondary); line-height: 1.6; margin-bottom: 8px; }
.dual-metric { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 8px 0; }
.metric-box { background: var(--td-bg-color-secondarycontainer, #f7f8fa); border-radius: 5px; padding: 7px 9px; }
.metric-box-lbl { font-size: 11px; color: var(--td-text-color-placeholder); }
.metric-box-val { font-size: 15px; font-weight: 700; margin-top: 2px; }
.metric-box-sub { font-size: 11px; color: var(--td-text-color-secondary); }
.attr-bar-wrap { margin: 6px 0 8px; }
.attr-bar-head { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px; }
.attr-bar { height: 6px; border-radius: 3px; background: #eee; overflow: hidden; display: flex; }
.attr-normal { background: var(--td-success-color, #2ba471); }
.attr-attack { background: var(--td-error-color, #d54941); }
.recover-timeline { background: var(--td-success-color-1, #f4fbf7); border-radius: 4px; padding: 5px 8px; font-size: 11.5px; color: var(--td-success-color, #2ba471); display: flex; justify-content: space-between; margin-bottom: 6px; }
.ev-actions { display: flex; justify-content: space-between; align-items: center; padding-top: 8px; border-top: 1px dashed var(--td-component-border, #eee); }
.ev-actions-left { display: flex; gap: 6px; flex-wrap: wrap; }
.notify-status { font-size: 11px; color: var(--td-text-color-placeholder); cursor: pointer; }
.notify-status:hover { color: var(--td-brand-color); }
.empty-calm-box { background: var(--td-bg-color-container, #fff); border-radius: 8px; padding: 16px; text-align: center; }
.empty-calm-title { font-weight: 600; color: var(--td-success-color, #2ba471); }
.empty-calm-desc, .empty-recent-text { font-size: 12px; color: var(--td-text-color-placeholder); margin-top: 4px; text-align: center; }
.drawer-ft { background: var(--td-bg-color-container, #fff); border-top: 1px solid var(--td-component-border, #e7e7e7); padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
.ban-info-box { background: var(--td-bg-color-secondarycontainer, #f7f8fa); border-radius: 6px; padding: 10px 12px; }
.ban-info-row { display: flex; gap: 8px; margin-bottom: 4px; }
.ban-field-lbl { margin-bottom: 6px; font-weight: 600; font-size: 12.5px; }
.layer-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.layer-card { border: 1px solid var(--td-component-border, #e7e7e7); border-radius: 6px; padding: 10px; cursor: pointer; transition: all 0.15s; }
.layer-card.active { border-color: var(--td-brand-color, #0052d9); background: var(--td-brand-color-1, #ecf2fe); }
.layer-card.fw.active { border-color: var(--td-error-color, #d54941); background: var(--td-error-color-1, #fff0ed); }
.layer-card.disabled { opacity: 0.55; cursor: not-allowed; }
.layer-card-hd { display: flex; align-items: center; gap: 6px; font-size: 12.5px; margin-bottom: 4px; }
.layer-card-desc { font-size: 11.5px; color: var(--td-text-color-secondary); line-height: 1.5; }
.dist-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 8px; flex-wrap: wrap; }
.timeline-list { border-left: 2px solid var(--td-brand-color-3, #b5c7ff); padding-left: 12px; display: flex; flex-direction: column; gap: 10px; }
.tl-item p { margin: 2px 0 0; font-size: 12px; color: var(--td-text-color-secondary); }
</style>
