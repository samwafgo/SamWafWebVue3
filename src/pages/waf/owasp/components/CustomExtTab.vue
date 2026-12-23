<template>
  <div class="custom-ext-wrap">
    <t-alert theme="info" :message="t('page.owasp.custom_ext.banner')" style="margin-bottom: 12px" />
    <t-alert
      v-if="engineMode === 'DetectionOnly'"
      theme="warning"
      :message="t('page.owasp.custom_ext.detection_only_tip')"
      style="margin-bottom: 12px"
    />

    <div class="custom-ext-layout">
      <!-- 左侧文件清单 -->
      <div class="custom-ext-sidebar">
        <div class="sidebar-head">
          <span class="sidebar-title">{{ t('page.owasp.custom_ext.file_list_title') }}</span>
          <t-button theme="primary" size="small" @click="openNewDialog">
            + {{ t('page.owasp.custom_ext.new_file') }}
          </t-button>
        </div>

        <div v-if="loading" style="padding: 20px 0; text-align: center">
          <t-loading size="small" />
        </div>
        <div v-else class="file-list">
          <div
            v-for="f in files"
            :key="f.name"
            class="file-item"
            :class="{ active: activeFile && activeFile.name === f.name }"
            @click="selectFile(f)"
          >
            <div class="file-item-top">
              <span class="file-name">{{ f.name }}</span>
              <t-tag v-if="f.system_managed" theme="default" variant="light" size="small">
                {{ t('page.owasp.custom_ext.system_readonly') }}
              </t-tag>
              <t-tag v-else-if="f.read_only" theme="warning" variant="light" size="small">
                {{ t('page.owasp.custom_ext.legacy_readonly') }}
              </t-tag>
              <t-switch
                v-else
                :value="f.enabled"
                size="small"
                @click.stop
                @change="(val: any) => onToggleFile(f, Boolean(val))"
              />
            </div>
            <div class="file-item-meta">
              <span>{{ t('page.owasp.custom_ext.rule_count', { n: f.rule_count }) }}</span>
              <span v-if="!f.system_managed && !f.read_only">
                · {{ f.enabled ? t('page.owasp.custom_ext.status_enabled') : t('page.owasp.custom_ext.status_disabled') }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧编辑区 -->
      <div class="custom-ext-editor">
        <template v-if="activeFile">
          <div class="editor-head">
            <div class="editor-title-group">
              <strong class="editor-filename">{{ activeFile.name }}</strong>
              <t-tag v-if="activeFile.system_managed" theme="default" variant="light" size="small">
                {{ t('page.owasp.custom_ext.system_readonly') }}
              </t-tag>
              <t-tag v-else-if="activeFile.read_only" theme="warning" variant="light" size="small">
                {{ t('page.owasp.custom_ext.legacy_readonly') }}
              </t-tag>
              <t-tag v-else :theme="activeFile.enabled ? 'success' : 'warning'" variant="light" size="small">
                {{ activeFile.enabled ? t('page.owasp.custom_ext.status_enabled') : t('page.owasp.custom_ext.status_disabled') }}
              </t-tag>
            </div>
            <div v-if="!activeFile.read_only" class="editor-head-ops">
              <t-popconfirm
                :content="t('page.owasp.custom_ext.delete_confirm', { name: activeFile.name })"
                @confirm="onDeleteFile"
              >
                <t-button theme="danger" variant="outline" size="small">
                  {{ t('page.owasp.custom_ext.delete_btn') }}
                </t-button>
              </t-popconfirm>
            </div>
          </div>

          <t-textarea
            v-model="editorContent"
            :readonly="activeFile.read_only"
            :autosize="{ minRows: 14, maxRows: 26 }"
            class="seclang-textarea"
          />

          <t-alert
            v-if="checkResult"
            :theme="checkResult.ok ? 'success' : 'error'"
            :message="checkResult.msg"
            style="margin-top: 10px"
          />

          <div class="editor-foot">
            <span class="id-hint">{{ t('page.owasp.custom_ext.id_hint') }}</span>
            <div v-if="!activeFile.read_only" class="editor-foot-ops">
              <t-button variant="outline" :loading="validating" @click="onValidate">
                {{ t('page.owasp.custom_ext.validate_btn') }}
              </t-button>
              <t-button theme="primary" :loading="saving" @click="onSave">
                {{ t('page.owasp.custom_ext.save_btn') }}
              </t-button>
            </div>
          </div>
        </template>
        <div v-else class="empty-tip">{{ t('page.owasp.custom_ext.empty_select') }}</div>
      </div>
    </div>

    <!-- 新建扩展文件弹窗 -->
    <t-dialog
      v-model:visible="newDialogVisible"
      :header="t('page.owasp.custom_ext.new_file_title')"
      width="560px"
      @confirm="onConfirmNewFile"
      @close="newDialogVisible = false"
    >
      <t-form :data="newForm" :label-width="90">
        <t-form-item :label="t('page.owasp.custom_ext.new_file_name_label')">
          <t-input v-model="newForm.name" :placeholder="t('page.owasp.custom_ext.new_file_name_ph')" />
        </t-form-item>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MessagePlugin } from 'tdesign-vue-next';

import {
  owaspCustomFileDeleteApi,
  owaspCustomFilesListApi,
  owaspCustomFileSaveApi,
  owaspCustomFileToggleApi,
  owaspCustomFileValidateApi,
} from '@/apis/owasp';

const props = withDefaults(
  defineProps<{
    initFile?: string;
  }>(),
  { initFile: '' },
);

const { t } = useI18n();

const loading = ref(false);
const validating = ref(false);
const saving = ref(false);
const engineMode = ref('');
const files = ref<Record<string, any>[]>([]);
const activeFile = ref<Record<string, any> | null>(null);
const editorContent = ref('');
const checkResult = ref<{ ok: boolean; msg: string } | null>(null);
const newDialogVisible = ref(false);
const newForm = reactive({ name: '30-local-exclusions.conf' });

onMounted(() => {
  loadFiles(props.initFile);
});

async function loadFiles(preferredName = '') {
  loading.value = true;
  try {
    const res = await owaspCustomFilesListApi();
    if (res.code === 0 && res.data) {
      files.value = res.data.files || [];
      engineMode.value = res.data.engine_mode || '';
      const targetName = preferredName || (activeFile.value && activeFile.value.name) || '';
      let found = files.value.find((f) => f.name === targetName || `overrides/${f.name}` === targetName);
      if (!found) {
        found = files.value.find((f) => !f.read_only) || files.value[0] || null;
      }
      if (found) {
        selectFile(found);
      } else {
        activeFile.value = null;
        editorContent.value = '';
      }
    } else {
      MessagePlugin.error(res.msg || '加载失败');
    }
  } finally {
    loading.value = false;
  }
}

function selectFile(f: Record<string, any>) {
  activeFile.value = f;
  editorContent.value = f.content || '';
  checkResult.value = null;
}

function openNewDialog() {
  const userCount = files.value.filter((f) => !f.system_managed).length;
  const prefix = Math.min(99, 30 + userCount * 10);
  newForm.name = `${prefix}-custom-rules.conf`;
  newDialogVisible.value = true;
}

async function onConfirmNewFile() {
  const name = (newForm.name || '').trim();
  if (!name) {
    MessagePlugin.warning(t('page.owasp.custom_ext.new_file_name_ph'));
    return;
  }
  const userCount = files.value.filter((f) => !f.system_managed).length;
  const suggestedId = 100101 + userCount * 100;
  const template = `# Custom OWASP extension rules (preserved across CRS upgrades)\n# Recommended rule ID range: 100000-199999\n\nSecRule REQUEST_URI "@beginsWith /api/example" \\\n    "id:${suggestedId},phase:1,pass,nolog,\\\n    msg:'Example local exclusion',\\\n    ctl:ruleRemoveTargetById=941100;ARGS:content"\n`;
  saving.value = true;
  try {
    const res = await owaspCustomFileSaveApi({ name, content: template });
    if (res.code === 0) {
      MessagePlugin.success(res.msg || t('page.owasp.custom_ext.save_ok'));
      newDialogVisible.value = false;
      await loadFiles(name);
    } else {
      MessagePlugin.error(res.msg || '创建失败');
    }
  } finally {
    saving.value = false;
  }
}

async function onValidate() {
  if (!activeFile.value) return;
  validating.value = true;
  checkResult.value = null;
  try {
    const res = await owaspCustomFileValidateApi({
      name: activeFile.value.name,
      content: editorContent.value,
    });
    if (res.code === 0) {
      checkResult.value = { ok: true, msg: res.msg || t('page.owasp.custom_ext.validate_ok') };
    } else {
      checkResult.value = { ok: false, msg: res.msg || '预检失败' };
    }
  } finally {
    validating.value = false;
  }
}

async function onSave() {
  if (!activeFile.value) return;
  saving.value = true;
  checkResult.value = null;
  try {
    const res = await owaspCustomFileSaveApi({
      name: activeFile.value.name,
      content: editorContent.value,
    });
    if (res.code === 0) {
      checkResult.value = { ok: true, msg: res.msg || t('page.owasp.custom_ext.save_ok') };
      MessagePlugin.success(res.msg || t('page.owasp.custom_ext.save_ok'));
      await loadFiles(activeFile.value.name);
    } else {
      checkResult.value = { ok: false, msg: res.msg || '保存失败' };
      MessagePlugin.error(res.msg || '保存失败');
    }
  } finally {
    saving.value = false;
  }
}

async function onToggleFile(f: Record<string, any>, enabled: boolean) {
  const res = await owaspCustomFileToggleApi({ name: f.name, enabled });
  if (res.code === 0) {
    MessagePlugin.success(res.msg || '操作成功');
  } else {
    MessagePlugin.error(res.msg || '操作失败');
  }
  await loadFiles(f.name);
}

async function onDeleteFile() {
  if (!activeFile.value) return;
  const res = await owaspCustomFileDeleteApi({ name: activeFile.value.name });
  if (res.code === 0) {
    MessagePlugin.success(res.msg || '已删除');
    activeFile.value = null;
    await loadFiles();
  } else {
    MessagePlugin.error(res.msg || '删除失败');
  }
}
</script>

<style scoped>
.custom-ext-layout {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}
.custom-ext-sidebar {
  width: 300px;
  flex-shrink: 0;
  border: 1px solid var(--td-component-stroke, #e7e7e7);
  border-radius: 4px;
  padding: 12px;
  background: var(--td-bg-color-secondarycontainer, #fafafa);
}
.sidebar-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}
.sidebar-title {
  font-weight: 600;
  font-size: 13px;
}
.file-item {
  padding: 8px 10px;
  border-radius: 4px;
  border: 1px solid var(--td-component-stroke, #e7e7e7);
  background: var(--td-bg-color-container, #fff);
  margin-bottom: 8px;
  cursor: pointer;
}
.file-item.active {
  border-color: var(--td-brand-color, #0052d9);
  background: var(--td-brand-color-light, #ecf2fe);
}
.file-item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.file-name {
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
  font-weight: 600;
  word-break: break-all;
}
.file-item-meta {
  font-size: 12px;
  color: var(--td-text-color-placeholder, #8c8c8c);
  margin-top: 4px;
}
.custom-ext-editor {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--td-component-stroke, #e7e7e7);
  border-radius: 4px;
  padding: 14px;
  background: var(--td-bg-color-container, #fff);
}
.editor-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  gap: 8px;
}
.editor-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
}
.editor-filename {
  font-family: Consolas, Monaco, monospace;
  font-size: 14px;
}
.seclang-textarea :deep(textarea) {
  font-family: Consolas, Monaco, monospace;
  font-size: 12.5px;
  line-height: 1.55;
}
.editor-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 12px;
  flex-wrap: wrap;
  gap: 8px;
}
.id-hint {
  font-size: 12px;
  color: var(--td-text-color-placeholder, #8c8c8c);
}
.editor-foot-ops {
  display: flex;
  gap: 8px;
}
.empty-tip {
  color: var(--td-text-color-placeholder, #8c8c8c);
  padding: 32px 0;
  text-align: center;
}
</style>
