<template>
  <div>
    <t-card class="list-card-container">
      <!-- 操作区：左侧增删操作 + 右侧编排模式(配置入口) -->
      <div class="rule-toolbar-actions">
        <div class="left-operation-container">
          <t-button @click="handleAddRule">{{ t('page.rule.button_add_rule') }}</t-button>
          <t-button theme="danger" variant="outline" :disabled="selectedRowKeys.length === 0" @click="handleBatchDelete">
            {{ t('page.rule.button_batch_delete') }}
          </t-button>
          <t-button theme="danger" :disabled="data.length === 0" @click="handleClearAll">
            {{ t('page.rule.button_clear_all') }}
          </t-button>
          <t-button
            theme="success"
            variant="outline"
            :disabled="selectedRowKeys.length === 0"
            :loading="batchSafeBotLoading"
            @click="handleBatchEnableSafeBot"
          >
            {{ t('page.rule.safe_bot.btn_batch_enable') }}
          </t-button>
        </div>
        <div class="right-operation-container">
          <t-button theme="default" variant="outline" @click="goToBotPack">
            {{ t('page.rule.safe_bot.btn_bot_pack') }} ↗
          </t-button>
          <t-button theme="primary" variant="outline" class="chain-mode-btn" @click="openChainMode">
            <template #icon><swap-icon /></template>
            {{ t('page.rule.chain_mode.entry') }}
          </t-button>
        </div>
      </div>

      <!-- 筛选区：单独一行 -->
      <div class="rule-toolbar-search">
        <t-form :data="searchformData" :label-width="70" layout="inline" colon>
          <t-form-item :label="t('page.rule.label_website')" name="host_code">
            <t-select v-model="searchformData.host_code" clearable filterable :style="{ width: '150px' }">
              <t-option v-for="(item, index) in host_dic" :key="index" :value="index" :label="item">
                {{ item }}
              </t-option>
            </t-select>
          </t-form-item>
          <t-form-item :label="t('page.rule.label_rule_name')" name="rule_name">
            <t-input v-model="searchformData.rule_name" class="search-input" clearable />
          </t-form-item>
          <t-form-item :label="t('page.rule.label_rule_code')" name="rule_code">
            <t-input v-model="searchformData.rule_code" class="search-input" clearable />
          </t-form-item>
          <t-form-item>
            <t-button theme="primary" @click="getList()">
              {{ t('common.search') }}
            </t-button>
          </t-form-item>
        </t-form>
      </div>

      <help-block :summary="t('page.rule.alert_message')" doc="guide/Rule" />
      <t-alert v-if="unprotectedGeoCount > 0" theme="info" close style="margin-bottom: 12px">
        <template #message>
          <div class="safe-bot-banner-inner">
            <span>
              {{ t('page.rule.safe_bot.banner_msg_prefix') }}
              <strong>{{ unprotectedGeoCount }}</strong>
              {{ t('page.rule.safe_bot.banner_msg_suffix') }}
              <t-link theme="primary" hover="color" style="margin-left: 8px" @click="goToBotPack">
                {{ t('page.rule.safe_bot.banner_link_bot_pack') }} ↗
              </t-link>
            </span>
            <t-button
              size="small"
              theme="primary"
              variant="outline"
              :loading="enableAllGeoLoading"
              @click="enableAllGeoVisible = true"
            >
              {{ t('page.rule.safe_bot.banner_btn_enable_all') }}
            </t-button>
          </div>
        </template>
      </t-alert>
      <div class="table-container">
        <t-table
          :columns="columns"
          size="small"
          :data="data"
          :row-key="rowKey"
          vertical-align="top"
          hover
          :pagination="pagination"
          :selected-row-keys="selectedRowKeys"
          :loading="dataLoading"
          @page-change="rehandlePageChange"
          @select-change="rehandleSelectChange"
        >
          <template #host_code="{ row }">
            <span>{{ host_dic[row.host_code] }}</span>
          </template>
          <template #rule_name="{ row }">
            <div class="rule-name-cell">
              <div class="rule-name-main">
                <t-tag :theme="ruleActionTagTheme(row)" variant="light" size="small" class="rule-action-tag">
                  {{ ruleActionTagLabel(row) }}
                </t-tag>
                <span class="rule-name-text" :title="row.rule_name">{{ row.rule_name }}</span>
                <t-tag v-if="row.is_geo_rule === 1" theme="primary" variant="light" size="small" class="rule-geo-tag">
                  {{ t('page.rule.safe_bot.tag_geo_badge') }}
                </t-tag>
              </div>
              <div class="rule-name-sub">
                <t-tooltip :content="`${t('page.rule.safe_bot.copy_code_tip')}: ${row.rule_code}`">
                  <span class="rule-code-chip" @click.stop="copyRuleCode(row.rule_code)">
                    {{ shortRuleCode(row.rule_code) }}
                  </span>
                </t-tooltip>
                <span class="rule-ver-chip">· v{{ row.rule_version || 1 }}</span>
              </div>
            </div>
          </template>
          <template #exempt_safe_bot="{ row }">
            <div v-if="isBlockActionRow(row)" class="safe-bot-cell">
              <t-switch size="small" :value="row.exempt_safe_bot === 1" @change="toggleRowExemptSafeBot($event, row)" />
              <t-tag v-if="row.exempt_safe_bot === 1" theme="success" variant="light" size="small">
                {{ t('page.rule.safe_bot.tag_on') }}
              </t-tag>
              <t-tag v-else theme="default" variant="light" size="small">
                {{ t('page.rule.safe_bot.tag_off') }}
              </t-tag>
            </div>
            <span v-else style="color: #999">{{ t('page.rule.safe_bot.non_block_na') }}</span>
          </template>
          <template #rule_status="{ row }">
            <t-switch
              size="small"
              :value="row.rule_status === 1"
              :label="[t('page.rule.rule_on'), t('page.rule.rule_off')]"
              @change="changeRuleStatusHandle(row)"
            />
          </template>
          <template #update_time="{ row }">
            <t-tooltip :content="`${t('common.create_time')}: ${row.create_time || '-'} | ${t('common.update_time')}: ${row.update_time || '-'}`">
              <span>{{ row.update_time || row.create_time }}</span>
            </t-tooltip>
          </template>

          <template #op="slotProps">
            <a class="t-button-link" @click="handleClickEdit(slotProps)">{{ t('common.edit') }}</a>
            <a class="t-button-link" @click="handleClickDelete(slotProps)">{{ t('common.delete') }}</a>
          </template>
        </t-table>
      </div>
    </t-card>

    <t-dialog
      v-model:visible="confirmVisible"
      :header="t('common.confirm_delete')"
      :body="confirmBody"
      :on-cancel="onCancel"
      @confirm="onConfirmDelete"
    />
    <t-dialog
      v-model:visible="batchDeleteVisible"
      :header="t('page.rule.confirm_batch_delete')"
      @confirm="onConfirmBatchDelete"
      @cancel="batchDeleteVisible = false"
    >
      {{ t('page.rule.confirm_batch_delete') }}
    </t-dialog>

    <t-dialog
      v-model:visible="clearAllVisible"
      :header="t('page.rule.confirm_clear_all')"
      @confirm="onConfirmClearAll"
      @cancel="clearAllVisible = false"
    >
      {{ t('page.rule.confirm_clear_all') }}
    </t-dialog>

    <t-dialog
      v-model:visible="enableAllGeoVisible"
      :header="t('page.rule.safe_bot.confirm_enable_all_title')"
      :confirm-btn="{ loading: enableAllGeoLoading }"
      @confirm="onConfirmEnableAllGeoSafeBot"
      @cancel="enableAllGeoVisible = false"
    >
      {{ t('page.rule.safe_bot.confirm_enable_all_body') }}
    </t-dialog>

    <!-- 规则编排模式设置(rule_chain_mode) -->
    <t-dialog v-model:visible="chainModeVisible" :header="t('page.rule.chain_mode.title')" width="640px" :footer="false">
      <t-alert theme="info" :message="t('page.rule.chain_mode.intro')" style="margin-bottom: 12px" />
      <t-radio-group v-model="chainMode" class="chain-mode-group">
        <div v-for="opt in chainModeOptions" :key="opt.value" class="chain-mode-item" @click="chainMode = opt.value">
          <t-radio :value="opt.value">
            <span class="chain-mode-label">{{ opt.label }}</span>
            <t-tag v-if="opt.recommend" theme="success" variant="light" size="small" class="chain-mode-tag">
              {{ t('page.rule.chain_mode.recommend') }}
            </t-tag>
          </t-radio>
          <div class="chain-mode-desc">{{ opt.desc }}</div>
        </div>
      </t-radio-group>
      <div class="chain-mode-ops">
        <t-button theme="primary" :loading="chainModeSaving" @click="saveChainMode">{{ t('common.save') }}</t-button>
        <t-button variant="outline" @click="chainModeVisible = false">{{ t('common.close') }}</t-button>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MessagePlugin, type PageInfo, type TableProps } from 'tdesign-vue-next';
import { SwapIcon } from 'tdesign-icons-vue-next';
import { getOnlineUrl } from '@/utils/usuallytool';
import {
  wafRuleListApi,
  wafRuleDelApi,
  wafRuleBatchDelApi,
  wafRuleDelAllApi,
  changeRuleStatus,
  wafRuleBatchExemptSafeBotApi,
  wafRuleEnableAllGeoExemptSafeBotApi,
  wafRuleUnprotectedGeoCountApi,
} from '@/apis/rules';
import { get_detail_by_item_api, edit_system_config_by_item_api } from '@/apis/systemconfig';
import { allhost } from '@/apis/host';

const { t } = useI18n();
const router = useRouter();

const batchDeleteVisible = ref(false);
const clearAllVisible = ref(false);
const confirmVisible = ref(false);

// 规则编排模式(rule_chain_mode)：0 默认(CC之后)，1 规则优先(推荐/最新)
const chainModeVisible = ref(false);
const chainModeSaving = ref(false);
const chainMode = ref('0');
const chainModeOptions = computed(() => [
  {
    value: '0',
    label: t('page.rule.chain_mode.mode0_label'),
    desc: t('page.rule.chain_mode.mode0_desc'),
    recommend: false,
  },
  {
    value: '1',
    label: t('page.rule.chain_mode.mode1_label'),
    desc: t('page.rule.chain_mode.mode1_desc'),
    recommend: true,
  },
]);

// 打开"规则编排模式"设置并读取当前值
function openChainMode() {
  chainModeVisible.value = true;
  get_detail_by_item_api({ item: 'rule_chain_mode' })
    .then((res) => {
      if (res.code === 0 && res.data) {
        chainMode.value = res.data.value === '1' ? '1' : '0';
      }
    })
    .catch((e: Error) => console.log(e));
}

// 保存"规则编排模式"（走系统配置 editByItem，后端会热同步到 global）
function saveChainMode() {
  chainModeSaving.value = true;
  edit_system_config_by_item_api({ item: 'rule_chain_mode', value: chainMode.value })
    .then((res) => {
      if (res.code === 0) {
        MessagePlugin.success(t('page.rule.chain_mode.saved'));
        chainModeVisible.value = false;
      } else {
        MessagePlugin.warning(res.msg || t('page.rule.chain_mode.save_fail'));
      }
    })
    .catch((e: Error) => {
      console.log(e);
      MessagePlugin.error(t('page.rule.chain_mode.save_fail'));
    })
    .finally(() => {
      chainModeSaving.value = false;
    });
}

const dataLoading = ref(false);
const data = ref<Record<string, any>[]>([]);
const selectedRowKeys = ref<(string | number)[]>([]);
const rowKey = 'rule_code';

const columns = computed<TableProps['columns']>(() => [
  { colKey: 'row-select', type: 'multiple', width: 48, fixed: 'left' },
  { title: t('page.rule.label_website'), align: 'left', width: 155, ellipsis: true, colKey: 'host_code' },
  { title: t('page.rule.safe_bot.col_rule_name_code'), align: 'left', minWidth: 260, colKey: 'rule_name' },
  { title: t('page.rule.label_rule_salience'), align: 'left', width: 72, colKey: 'salience' },
  { title: t('page.rule.safe_bot.col_title'), align: 'left', width: 126, colKey: 'exempt_safe_bot' },
  { title: t('page.rule.label_rule_status'), colKey: 'rule_status', width: 76 },
  { title: t('common.update_time'), width: 152, ellipsis: true, colKey: 'update_time' },
  { align: 'left', width: 100, fixed: 'right', colKey: 'op', title: t('common.op') },
]);

const unprotectedGeoCount = ref(0);
const enableAllGeoVisible = ref(false);
const enableAllGeoLoading = ref(false);
const batchSafeBotLoading = ref(false);

const pagination = reactive({ total: 0, current: 1, pageSize: 10 });

const searchformData = reactive({
  rule_name: '',
  host_code: '',
  rule_code: '',
});

const deleteIdx = ref(-1);
const host_dic = ref<Record<string, string>>({});

const confirmBody = computed(() => {
  if (deleteIdx.value > -1) {
    return t('common.data_delete_warning');
  }
  return '';
});

function loadHostList() {
  return new Promise<void>((resolve, reject) => {
    allhost()
      .then((res) => {
        if (res.code === 0) {
          (res.data as { value: string; label: string }[]).forEach((item) => {
            host_dic.value[item.value] = item.label;
          });
        }
        resolve();
      })
      .catch((e: Error) => {
        console.log(e);
        reject(e);
      });
  });
}

function getList() {
  dataLoading.value = true;
  wafRuleListApi({
    pageSize: pagination.pageSize,
    pageIndex: pagination.current,
    ...searchformData,
  })
    .then((res) => {
      if (res.code === 0) {
        data.value = res.data.list ?? [];
        pagination.total = res.data.total;
      }
    })
    .catch((e: Error) => {
      console.log(e);
    })
    .finally(() => {
      dataLoading.value = false;
    });
  loadUnprotectedGeoCount();
}

function isBlockActionRow(row: Record<string, any>) {
  const act = (row && row.rule_action) || 'deny';
  return act === 'deny' || act === 'ban' || act === 'drop';
}

function ruleActionTagTheme(row: Record<string, any>): 'danger' | 'success' | 'default' {
  const act = (row && row.rule_action) || 'deny';
  if (act === 'allow') return 'success';
  if (act === 'log') return 'default';
  return 'danger';
}

function ruleActionTagLabel(row: Record<string, any>) {
  const act = (row && row.rule_action) || 'deny';
  const map: Record<string, string> = {
    deny: t('page.rule.safe_bot.act_deny'),
    ban: t('page.rule.safe_bot.act_ban'),
    drop: t('page.rule.safe_bot.act_drop'),
    allow: t('page.rule.safe_bot.act_allow'),
    log: t('page.rule.safe_bot.act_log'),
  };
  return map[act] || map.deny;
}

function shortRuleCode(code: string) {
  if (!code) return '-';
  const s = String(code);
  return s.length > 10 ? `${s.slice(0, 8)}…` : s;
}

function copyRuleCode(code: string) {
  if (!code) return;
  const done = () => MessagePlugin.success(t('page.rule.safe_bot.copy_code_ok'));
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code).then(done).catch(() => fallbackCopyText(code, done));
  } else {
    fallbackCopyText(code, done);
  }
}

function fallbackCopyText(text: string, onDone: () => void) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    onDone();
  } catch (e) {
    console.log(e);
  }
}

function goToBotPack() {
  router.push({ name: 'WafBotPack' });
}

function loadUnprotectedGeoCount() {
  wafRuleUnprotectedGeoCountApi({ host_code: searchformData.host_code || '' })
    .then((res) => {
      if (res && res.code === 0 && res.data) {
        unprotectedGeoCount.value = Number(res.data.count || 0);
      }
    })
    .catch((e: Error) => console.log(e));
}

function toggleRowExemptSafeBot(val: any, row: Record<string, any>) {
  const prev = row.exempt_safe_bot === 1 ? 1 : 0;
  const next = val ? 1 : 0;
  row.exempt_safe_bot = next;
  wafRuleBatchExemptSafeBotApi({
    codes: [row.rule_code],
    exempt_safe_bot: next,
  })
    .then((res) => {
      if (res && res.code === 0) {
        MessagePlugin.success(t('page.rule.safe_bot.toggle_success'));
        loadUnprotectedGeoCount();
      } else {
        row.exempt_safe_bot = prev;
        MessagePlugin.warning((res && res.msg) || t('common.operation_failed'));
      }
    })
    .catch((e: Error) => {
      console.log(e);
      row.exempt_safe_bot = prev;
      MessagePlugin.error(t('common.operation_failed'));
    });
}

function handleBatchEnableSafeBot() {
  if (!selectedRowKeys.value.length) return;
  batchSafeBotLoading.value = true;
  wafRuleBatchExemptSafeBotApi({
    codes: selectedRowKeys.value,
    exempt_safe_bot: 1,
  })
    .then((res) => {
      if (res && res.code === 0) {
        MessagePlugin.success(res.msg || t('page.rule.safe_bot.batch_success'));
        selectedRowKeys.value = [];
        getList();
      } else {
        MessagePlugin.warning((res && res.msg) || t('common.operation_failed'));
      }
    })
    .catch((e: Error) => {
      console.log(e);
      MessagePlugin.error(t('common.operation_failed'));
    })
    .finally(() => {
      batchSafeBotLoading.value = false;
    });
}

function onConfirmEnableAllGeoSafeBot() {
  enableAllGeoLoading.value = true;
  wafRuleEnableAllGeoExemptSafeBotApi({ host_code: searchformData.host_code || '' })
    .then((res) => {
      if (res && res.code === 0) {
        MessagePlugin.success(res.msg || t('page.rule.safe_bot.enable_all_success'));
        enableAllGeoVisible.value = false;
        getList();
      } else {
        MessagePlugin.warning((res && res.msg) || t('common.operation_failed'));
      }
    })
    .catch((e: Error) => {
      console.log(e);
      MessagePlugin.error(t('common.operation_failed'));
    })
    .finally(() => {
      enableAllGeoLoading.value = false;
    });
}

function rehandlePageChange(pageInfo: PageInfo) {
  pagination.current = pageInfo.current;
  if (pagination.pageSize !== pageInfo.pageSize) {
    pagination.current = 1;
    pagination.pageSize = pageInfo.pageSize;
  }
  getList();
}

function rehandleSelectChange(keys: (string | number)[]) {
  selectedRowKeys.value = keys;
}

function handleClickEdit(e: { row: Record<string, any> }) {
  router.push({
    path: '/waf-host/wafruleedit',
    query: { type: 'edit', code: e.row.rule_code },
  });
}

function handleAddRule() {
  router.push({
    path: '/waf-host/wafruleedit',
    query: { type: 'add' },
  });
}

function handleClickDelete(e: { rowIndex: number }) {
  deleteIdx.value = e.rowIndex;
  confirmVisible.value = true;
}

function onConfirmDelete() {
  confirmVisible.value = false;
  const { rule_code } = data.value[deleteIdx.value];
  wafRuleDelApi({ code: rule_code })
    .then((res) => {
      if (res.code === 0) {
        pagination.current = 1;
        getList();
        MessagePlugin.success(res.msg);
      } else {
        MessagePlugin.warning(res.msg);
      }
    })
    .catch((e: Error) => console.log(e));
  resetIdx();
}

function onCancel() {
  resetIdx();
}

function resetIdx() {
  deleteIdx.value = -1;
}

// 批量删除处理
function handleBatchDelete() {
  if (selectedRowKeys.value.length === 0) {
    MessagePlugin.warning(t('page.rule.no_data_selected'));
    return;
  }
  batchDeleteVisible.value = true;
}

function handleClearAll() {
  clearAllVisible.value = true;
}

function onConfirmBatchDelete() {
  batchDeleteVisible.value = false;
  const codes = selectedRowKeys.value
    .map((key) => {
      const item = data.value.find((d) => d.rule_code === key);
      return item ? item.rule_code : null;
    })
    .filter((code) => code !== null);

  wafRuleBatchDelApi({ codes })
    .then((res) => {
      if (res.code === 0) {
        getList();
        selectedRowKeys.value = [];
        MessagePlugin.success(t('page.rule.batch_delete_success'));
      } else {
        MessagePlugin.warning(res.msg);
      }
    })
    .catch((e: Error) => {
      console.log(e);
      MessagePlugin.error(t('page.rule.batch_delete_failed'));
    });
}

function onConfirmClearAll() {
  clearAllVisible.value = false;
  wafRuleDelAllApi({ host_code: searchformData.host_code })
    .then((res) => {
      if (res.code === 0) {
        getList();
        selectedRowKeys.value = [];
        MessagePlugin.success(t('page.rule.clear_all_success'));
      } else {
        MessagePlugin.warning(res.msg);
      }
    })
    .catch((e: Error) => {
      console.log(e);
      MessagePlugin.error(t('page.rule.clear_failed'));
    });
}


// 修改规则状态（点击开关切换为相反状态）
function changeRuleStatusHandle(row: Record<string, any>) {
  const currentStatus = row.rule_status === 1 ? 1 : 0;
  const newStatus = currentStatus === 1 ? 0 : 1;

  changeRuleStatus({ code: row.rule_code, rule_status: newStatus })
    .then((res) => {
      if (res.code === 0) {
        row.rule_status = newStatus;
        MessagePlugin.success(res.msg);
      } else {
        row.rule_status = currentStatus;
        MessagePlugin.warning(res.msg);
      }
    })
    .catch((e: Error) => {
      console.log(e);
      row.rule_status = currentStatus;
      MessagePlugin.error(t('common.operation_failed'));
    });
}

onMounted(() => {
  loadHostList().then(() => {
    getList();
  });
});
</script>

<style scoped>
/* 操作区：增删操作(左) + 编排模式(右) 一行分列 */
.rule-toolbar-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

/* 筛选区：单独一行，与操作区用分隔线区隔 */
.rule-toolbar-search {
  padding-top: 12px;
  border-top: 1px solid var(--td-component-stroke);
  margin-bottom: 8px;
}

.rule-toolbar-search :deep(.t-form__item) {
  margin-bottom: 8px;
}

.chain-mode-btn :deep(.t-icon) {
  margin-right: 4px;
}

.left-operation-container {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.search-input {
  width: 200px;
}

.chain-mode-group {
  display: block;
  width: 100%;
}

.chain-mode-item {
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
  padding: 10px 12px;
  margin-bottom: 10px;
  cursor: pointer;
}

.chain-mode-item:hover {
  border-color: var(--td-brand-color);
}

.chain-mode-label {
  font-weight: 500;
}

.chain-mode-tag {
  margin-left: 8px;
}

.chain-mode-desc {
  color: var(--td-text-color-secondary);
  font-size: 12px;
  margin-top: 6px;
  padding-left: 24px;
  line-height: 1.6;
}

.chain-mode-ops {
  margin-top: 16px;
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.right-operation-container {
  display: flex;
  gap: 8px;
  align-items: center;
}

.safe-bot-banner-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
}

.safe-bot-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rule-name-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.rule-name-main {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.rule-action-tag,
.rule-geo-tag {
  flex-shrink: 0;
}

.rule-name-text {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rule-name-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--td-text-color-secondary);
  font-family: Consolas, Menlo, monospace;
}

.rule-code-chip {
  cursor: pointer;
  padding: 0 3px;
  border-radius: 2px;
}

.rule-code-chip:hover {
  background: var(--td-brand-color-1);
  color: var(--td-brand-color);
}
</style>
