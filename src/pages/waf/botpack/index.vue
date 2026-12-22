<template>
  <div>
    <t-card class="list-card-container" :bordered="false">
      <!-- 顶部：版本与官方包升级条（对齐内置专项防护策略） -->
      <div class="bp-header">
        <div>
          <div class="bp-title-row">
            <span class="bp-title">搜索引擎爬虫库</span>
            <t-tag theme="primary" variant="light" size="small">爬虫包版本：{{ packVersion || '-' }}</t-tag>
            <t-tag v-if="updatedAt" theme="default" variant="light" size="small">更新日期：{{ updatedAt }}</t-tag>
            <t-tag v-if="locked" theme="warning" variant="light" size="small">已锁定 (lock.txt)</t-tag>
          </div>
          <div class="bp-desc">
            命中官方/手动 CIDR 时 0ms 免 DNS 直接授予强验证；未命中时自动回退 FCrDNS 兜底。
          </div>
        </div>
        <div class="bp-actions">
          <t-button variant="outline" :loading="checking" @click="onCheckUpgrade">检查爬虫包更新</t-button>
          <t-button variant="outline" :loading="reloading" @click="onReloadDisk">从磁盘重载</t-button>
          <t-button variant="outline" @click="openTestDialog">在线验真测试</t-button>
          <t-button theme="primary" @click="openDrawer(null)">新增自定义爬虫</t-button>
        </div>
      </div>

      <!-- 威胁情报自动保护联动条 -->
      <t-alert
        :theme="threatExcludeVerifiedBots ? 'success' : 'warning'"
        :style="{ marginBottom: '14px' }"
      >
        <template #message>
          <div class="bp-link-row">
            <div>
              <strong>威胁情报防误杀联动：</strong>
              <span v-if="threatExcludeVerifiedBots">
                已开启 — 威胁情报订阅（如 USTC / FireHOL）在同步与落地系统防火墙时，会自动排除下方已启用的 <b>{{ activeOfficialCIDRCount }}</b> 条主流搜索引擎官方 CIDR（伪造 UA 的恶意 IP 仍会被正常拦截）。
              </span>
              <span v-else>
                已关闭 — 公共威胁情报源可能误收必应/谷歌/百度等官方抓取 IP，导致 403 或系统防火墙丢包。建议开启保护。
              </span>
            </div>
            <div class="bp-link-ctrl">
              <t-switch
                :value="threatExcludeVerifiedBots"
                :loading="linking"
                @change="(v: any) => onToggleThreatLink(Boolean(v))"
              />
            </div>
          </div>
        </template>
      </t-alert>

      <!-- 筛选条 -->
      <div class="bp-toolbar">
        <t-input
          v-model="searchKeyword"
          :style="{ width: '260px' }"
          placeholder="搜索爬虫名称 / 标识 / UA 关键字..."
          clearable
        />
        <t-select v-model="filterSource" :style="{ width: '150px' }">
          <t-option value="all" label="全部来源" />
          <t-option value="builtin" label="内置搜索引擎" />
          <t-option value="custom" label="用户自定义" />
        </t-select>
        <span class="bp-stat-text">
          已启用 {{ enabledBotCount }} / {{ totalBotCount }} 个爬虫 · 官方有效网段 {{ activeOfficialCIDRCount }} 条
        </span>
      </div>

      <!-- 爬虫列表 -->
      <t-table
        :data="filteredBots"
        :columns="columns"
        row-key="code"
        :loading="loading"
        hover
        size="medium"
      >
        <template #name="{ row }">
          <div class="bp-name-cell">
            <span class="bp-name">{{ row.name }}</span>
            <t-tag v-if="row.is_custom" theme="primary" variant="light" size="small">自定义</t-tag>
            <t-tag v-else theme="default" variant="light" size="small">内置</t-tag>
          </div>
          <div class="bp-code-sub">{{ row.code }}</div>
        </template>

        <template #ua="{ row }">
          <div class="bp-mono">{{ formatList(row.ua_keywords, row.extra_ua_keywords) }}</div>
        </template>

        <template #verify="{ row }">
          <div class="bp-tag-row">
            <t-tag v-if="row.official_cidr_count > 0 || (row.extra_cidrs && row.extra_cidrs.length > 0)" theme="success" variant="light" size="small">
              ① CIDR 优先
            </t-tag>
            <t-tag v-if="(row.ptr_suffixes && row.ptr_suffixes.length > 0) || (row.extra_ptr_suffixes && row.extra_ptr_suffixes.length > 0)" theme="primary" variant="light" size="small">
              ② FCrDNS 兜底
            </t-tag>
          </div>
          <div v-if="formatList(row.ptr_suffixes, row.extra_ptr_suffixes)" class="bp-ptr-sub">
            PTR: {{ formatList(row.ptr_suffixes, row.extra_ptr_suffixes) }}
          </div>
        </template>

        <template #cidrs="{ row }">
          <div>
            <b>{{ row.official_cidr_count }}</b> 条官方段
            <span v-if="row.extra_cidrs && row.extra_cidrs.length > 0" class="bp-extra-cnt">
              (+{{ row.extra_cidrs.length }} 手动)
            </span>
          </div>
        </template>

        <template #enabled="{ row }">
          <t-switch :value="row.enabled" size="small" @change="(v: any) => onToggleBot(row, Boolean(v))" />
        </template>

        <template #op="{ row }">
          <a class="t-button-link" @click="openDrawer(row)">配置</a>
          <a v-if="row.is_custom" class="t-button-link bp-del-link" @click="onDeleteBot(row)">删除</a>
        </template>
      </t-table>
    </t-card>

    <!-- 编辑 / 新增抽屉 -->
    <t-drawer
      v-model:visible="drawerVisible"
      :header="drawerForm.is_custom ? (drawerEditing ? '编辑自定义爬虫' : '新增自定义爬虫') : '配置内置爬虫：' + drawerForm.name"
      size="540px"
      :confirm-btn="{ content: '保存并热重载', loading: saving }"
      @confirm="onSaveDrawer"
    >
      <t-form label-align="top">
        <t-form-item v-if="drawerForm.is_custom" label="爬虫标识 (code)" help="小写字母、数字、下划线或短横线，留空自动生成">
          <t-input v-model="drawerForm.code" :disabled="drawerEditing" placeholder="如 custom_probe" />
        </t-form-item>
        <t-form-item label="爬虫名称">
          <t-input v-model="drawerForm.name" :disabled="!drawerForm.is_custom" placeholder="例如：自有监控探针" />
        </t-form-item>
        <t-form-item label="启用该爬虫识别">
          <t-switch v-model="drawerForm.enabled" />
        </t-form-item>
        <t-form-item
          :label="drawerForm.is_custom ? 'UA 匹配关键字（逗号或换行分隔，不区分大小写）' : '追加 UA 关键字（官方内置关键字始终保留）'"
          help="命中后进入身份验真，绝不会仅凭 UA 放行"
        >
          <div v-if="!drawerForm.is_custom && drawerOfficialUA.length" class="bp-readonly-box">
            官方内置：{{ drawerOfficialUA.join(', ') }}
          </div>
          <t-input v-model="drawerForm.ua_keywords" placeholder="例如：bingbot, bingpreview" />
        </t-form-item>
        <t-form-item
          :label="drawerForm.is_custom ? 'FCrDNS 反向解析域名后缀（可选，须以点开头和结尾）' : '追加 PTR 域名后缀（可选）'"
          help="例如：.search.msn.com.，未命中 CIDR 时触发 FCrDNS 兜底"
        >
          <div v-if="!drawerForm.is_custom && drawerOfficialPTR.length" class="bp-readonly-box">
            官方内置：{{ drawerOfficialPTR.join(', ') }}
          </div>
          <t-input v-model="drawerForm.ptr_suffixes" placeholder="例如：.example.com." />
        </t-form-item>
        <t-form-item
          :label="drawerForm.is_custom ? '自定义 CIDR / 单 IP 网段（每行一条）' : '手动补充 CIDR / 单 IP 网段（每行一条，与官方段取并集）'"
          help="安全校验：拒绝 0.0.0.0/0、::/0 及宽于 /8 的 IPv4 网段"
        >
          <t-textarea
            v-model="drawerForm.extra_cidrs"
            :autosize="{ minRows: 4, maxRows: 8 }"
            placeholder="例如：&#10;40.77.167.0/24&#10;20.15.133.160/27"
          />
        </t-form-item>
        <t-form-item v-if="!drawerForm.is_custom && drawerOfficialCIDRs.length" :label="'当前官方内置 CIDR（只读，共 ' + drawerOfficialCIDRs.length + ' 条）'">
          <t-textarea
            :value="drawerOfficialCIDRs.join('\n')"
            readonly
            :autosize="{ minRows: 3, maxRows: 6 }"
          />
        </t-form-item>
        <t-form-item label="备注">
          <t-input v-model="drawerForm.remarks" placeholder="选填" />
        </t-form-item>
      </t-form>
    </t-drawer>

    <!-- 在线验真弹窗 -->
    <t-dialog
      v-model:visible="testVisible"
      header="搜索引擎爬虫在线验真"
      width="640px"
      :footer="false"
    >
      <div class="bp-preset-row">
        <span class="bp-preset-label">快捷案例：</span>
        <t-button size="small" variant="outline" @click="fillTestPreset('bing')">必应官方 IP</t-button>
        <t-button size="small" variant="outline" @click="fillTestPreset('bing_preview')">BingPreview 快照</t-button>
        <t-button size="small" variant="outline" @click="fillTestPreset('fake')">伪造 Bingbot</t-button>
      </div>
      <t-form label-align="top">
        <t-form-item label="来访 IP">
          <t-input v-model="testForm.ip" placeholder="例如：40.77.167.25" />
        </t-form-item>
        <t-form-item label="User-Agent">
          <t-input v-model="testForm.user_agent" placeholder="粘贴完整 User-Agent" />
        </t-form-item>
        <t-form-item>
          <t-button theme="primary" :loading="testing" @click="onRunTest">开始验真</t-button>
        </t-form-item>
      </t-form>
      <t-alert
        v-if="testResult"
        :theme="testResult.is_normal_bot ? 'success' : (testResult.matched ? 'error' : 'info')"
        :style="{ marginTop: '12px' }"
      >
        <template #message>
          <div><b>判定结果：</b>{{ testResult.matched ? testResult.bot_name : '普通访客（未命中爬虫关键字）' }}</div>
          <div style="margin-top: 4px;">
            强验证 (CC豁免)：<b>{{ testResult.strong_verified ? '是' : '否' }}</b> ·
            验证方式：<b>{{ testResult.verify_method }}</b> ·
            威胁情报自动保护：<b>{{ testResult.threat_exclude_covered ? '已受保护（不会被 USTC 等误杀）' : '未覆盖' }}</b>
          </div>
          <div style="margin-top: 4px;">{{ testResult.detail }}</div>
        </template>
      </t-alert>
    </t-dialog>

    <!-- 官方爬虫包升级确认弹窗 -->
    <t-dialog
      v-model:visible="upgradeVisible"
      header="搜索引擎爬虫库在线升级"
      width="560px"
      :confirm-btn="upgradeInfo && upgradeInfo.need_update && !upgradeInfo.locked ? { content: '立即升级并热生效', loading: applying } : null"
      @confirm="onApplyUpgrade"
    >
      <div v-if="upgradeInfo">
        <p>当前本地版本：<b>{{ upgradeInfo.current_version }}</b></p>
        <p>官方最新版本：<b>{{ upgradeInfo.latest_version }}</b></p>
        <t-alert v-if="upgradeInfo.locked" theme="warning" message="检测到 data/samwafbotpack/lock.txt，本地爬虫库已被锁定，无法在线覆盖。" />
        <t-alert v-else-if="!upgradeInfo.need_update" theme="success" message="当前已是最新爬虫库版本，无需升级。" />
        <t-alert v-else theme="info" :message="upgradeInfo.changelog || '发现新版本官方爬虫库，点击升级将校验 Ed25519 签名与 SHA256 后自动热重载，且保留您的自定义配置。'" />
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  wafBotPackListApi,
  wafBotPackSaveApi,
  wafBotPackToggleApi,
  wafBotPackDelApi,
  wafBotPackTestApi,
  wafBotPackThreatLinkApi,
  wafBotPackUpdateCheckApi,
  wafBotPackUpdateApplyApi,
  wafBotPackReloadApi,
} from '@/apis/bot_pack';

const loading = ref(false);
const checking = ref(false);
const applying = ref(false);
const reloading = ref(false);
const linking = ref(false);
const saving = ref(false);
const testing = ref(false);

const packVersion = ref('');
const updatedAt = ref('');
const locked = ref(false);
const threatExcludeVerifiedBots = ref(true);
const activeOfficialCIDRCount = ref(0);
const enabledBotCount = ref(0);
const totalBotCount = ref(0);
const bots = ref<any[]>([]);

const searchKeyword = ref('');
const filterSource = ref('all');

const drawerVisible = ref(false);
const drawerEditing = ref(false);
const drawerOfficialUA = ref<string[]>([]);
const drawerOfficialPTR = ref<string[]>([]);
const drawerOfficialCIDRs = ref<string[]>([]);
const drawerForm = reactive({
  code: '',
  name: '',
  is_custom: true,
  enabled: true,
  ua_keywords: '',
  ptr_suffixes: '',
  extra_cidrs: '',
  remarks: '',
});

const testVisible = ref(false);
const testForm = reactive({
  ip: '40.77.167.25',
  user_agent: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
});
const testResult = ref<any>(null);

const upgradeVisible = ref(false);
const upgradeInfo = ref<any>(null);

const columns = [
  { title: '爬虫名称', colKey: 'name', width: 170 },
  { title: 'UA 关键字（不区分大小写）', colKey: 'ua', ellipsis: true },
  { title: '验证方式', colKey: 'verify', width: 220 },
  { title: '官方 / 手动网段', colKey: 'cidrs', width: 170 },
  { title: '启用', colKey: 'enabled', width: 80 },
  { title: '操作', colKey: 'op', width: 110 },
];

const filteredBots = computed(() => {
  const q = (searchKeyword.value || '').trim().toLowerCase();
  return (bots.value || []).filter((b: any) => {
    if (filterSource.value === 'builtin' && b.is_custom) return false;
    if (filterSource.value === 'custom' && !b.is_custom) return false;
    if (!q) return true;
    const text = [b.name, b.code, ...(b.ua_keywords || []), ...(b.extra_ua_keywords || [])].join(' ').toLowerCase();
    return text.includes(q);
  });
});

function formatList(a: string[] = [], b: string[] = []) {
  return [...(a || []), ...(b || [])].filter(Boolean).join(', ');
}

function loadList() {
  loading.value = true;
  wafBotPackListApi()
    .then((res: any) => {
      if (res.code === 0 && res.data) {
        packVersion.value = res.data.pack_version || '';
        updatedAt.value = res.data.updated_at || '';
        locked.value = !!res.data.locked;
        threatExcludeVerifiedBots.value = !!res.data.threat_exclude_verified_bots;
        activeOfficialCIDRCount.value = res.data.active_official_cidr_count || 0;
        enabledBotCount.value = res.data.enabled_bot_count || 0;
        totalBotCount.value = res.data.total_bot_count || 0;
        bots.value = res.data.bots || [];
      }
    })
    .finally(() => {
      loading.value = false;
    });
}

function onToggleThreatLink(val: boolean) {
  linking.value = true;
  wafBotPackThreatLinkApi({ enabled: val })
    .then((res: any) => {
      if (res.code === 0) {
        threatExcludeVerifiedBots.value = val;
        MessagePlugin.success(res.msg || '已更新联动配置');
      } else {
        MessagePlugin.error(res.msg || '更新失败');
      }
    })
    .finally(() => {
      linking.value = false;
    });
}

function onToggleBot(row: any, val: boolean) {
  wafBotPackToggleApi({ code: row.code, enabled: val }).then((res: any) => {
    if (res.code === 0) {
      MessagePlugin.success(res.msg || '操作成功');
      loadList();
    } else {
      MessagePlugin.error(res.msg || '操作失败');
    }
  });
}

function onDeleteBot(row: any) {
  wafBotPackDelApi({ code: row.code }).then((res: any) => {
    if (res.code === 0) {
      MessagePlugin.success('删除成功');
      loadList();
    } else {
      MessagePlugin.error(res.msg || '删除失败');
    }
  });
}

function openDrawer(row: any) {
  if (row) {
    drawerEditing.value = true;
    drawerOfficialUA.value = row.ua_keywords || [];
    drawerOfficialPTR.value = row.ptr_suffixes || [];
    drawerOfficialCIDRs.value = row.official_cidrs || [];
    Object.assign(drawerForm, {
      code: row.code,
      name: row.name,
      is_custom: !!row.is_custom,
      enabled: !!row.enabled,
      ua_keywords: (row.extra_ua_keywords || []).join(', '),
      ptr_suffixes: (row.extra_ptr_suffixes || []).join(', '),
      extra_cidrs: (row.extra_cidrs || []).join('\n'),
      remarks: row.remarks || '',
    });
  } else {
    drawerEditing.value = false;
    drawerOfficialUA.value = [];
    drawerOfficialPTR.value = [];
    drawerOfficialCIDRs.value = [];
    Object.assign(drawerForm, {
      code: '',
      name: '',
      is_custom: true,
      enabled: true,
      ua_keywords: '',
      ptr_suffixes: '',
      extra_cidrs: '',
      remarks: '',
    });
  }
  drawerVisible.value = true;
}

function onSaveDrawer() {
  saving.value = true;
  wafBotPackSaveApi({ ...drawerForm })
    .then((res: any) => {
      if (res.code === 0) {
        MessagePlugin.success(res.msg || '保存成功');
        drawerVisible.value = false;
        loadList();
      } else {
        MessagePlugin.error(res.msg || '保存失败');
      }
    })
    .finally(() => {
      saving.value = false;
    });
}

function openTestDialog() {
  testResult.value = null;
  testVisible.value = true;
}

function fillTestPreset(kind: string) {
  if (kind === 'bing') {
    testForm.ip = '40.77.167.25';
    testForm.user_agent = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)';
  } else if (kind === 'bing_preview') {
    testForm.ip = '52.167.144.88';
    testForm.user_agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) BingPreview/1.0b';
  } else {
    testForm.ip = '185.220.101.42';
    testForm.user_agent = 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)';
  }
  onRunTest();
}

function onRunTest() {
  testing.value = true;
  wafBotPackTestApi({ ...testForm })
    .then((res: any) => {
      if (res.code === 0) {
        testResult.value = res.data;
      } else {
        MessagePlugin.error(res.msg || '验证失败');
      }
    })
    .finally(() => {
      testing.value = false;
    });
}

function onCheckUpgrade() {
  checking.value = true;
  wafBotPackUpdateCheckApi()
    .then((res: any) => {
      if (res.code === 0) {
        upgradeInfo.value = res.data;
        upgradeVisible.value = true;
      } else {
        MessagePlugin.error(res.msg || '检查更新失败');
      }
    })
    .finally(() => {
      checking.value = false;
    });
}

function onApplyUpgrade() {
  applying.value = true;
  wafBotPackUpdateApplyApi()
    .then((res: any) => {
      if (res.code === 0) {
        MessagePlugin.success(res.msg || '升级成功');
        upgradeVisible.value = false;
        loadList();
      } else {
        MessagePlugin.error(res.msg || '升级失败');
      }
    })
    .finally(() => {
      applying.value = false;
    });
}

function onReloadDisk() {
  reloading.value = true;
  wafBotPackReloadApi()
    .then((res: any) => {
      if (res.code === 0) {
        MessagePlugin.success(res.msg || '已从磁盘重载');
        loadList();
      } else {
        MessagePlugin.error(res.msg || '重载失败');
      }
    })
    .finally(() => {
      reloading.value = false;
    });
}

onMounted(() => {
  loadList();
});
</script>

<style scoped>
.bp-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.bp-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.bp-title {
  font-size: 16px;
  font-weight: 600;
}
.bp-desc {
  font-size: 12px;
  color: var(--td-text-color-secondary);
  margin-top: 4px;
}
.bp-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.bp-link-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.bp-link-ctrl {
  flex-shrink: 0;
}
.bp-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.bp-stat-text {
  margin-left: auto;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}
.bp-name-cell {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bp-name {
  font-weight: 600;
}
.bp-code-sub {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
  font-family: Consolas, monospace;
}
.bp-mono {
  font-family: Consolas, monospace;
  font-size: 12px;
}
.bp-tag-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.bp-ptr-sub {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
  margin-top: 4px;
  font-family: Consolas, monospace;
}
.bp-extra-cnt {
  color: var(--td-brand-color);
  font-size: 12px;
}
.bp-del-link {
  color: var(--td-error-color);
  margin-left: 8px;
}
.bp-readonly-box {
  background: var(--td-bg-color-container-hover);
  padding: 6px 10px;
  border-radius: 3px;
  font-size: 12px;
  font-family: Consolas, monospace;
  color: var(--td-text-color-secondary);
  margin-bottom: 6px;
}
.bp-preset-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.bp-preset-label {
  font-size: 12px;
  color: var(--td-text-color-secondary);
}
</style>
