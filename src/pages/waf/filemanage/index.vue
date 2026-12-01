<template>
  <div>
    <t-card class="list-card-container">
      <t-row justify="space-between" align="middle">
        <div class="left-operation-container">
          <t-button
            theme="danger"
            variant="outline"
            :disabled="selectedRowKeys.length === 0"
            @click="handleClickBatchDelete"
          >
            {{ t('page.filemanage.button_batch_delete') }}<span v-if="selectedRowKeys.length > 0"> ({{ selectedRowKeys.length }})</span>
          </t-button>
          <t-button
            theme="default"
            variant="outline"
            :style="{ marginLeft: '8px' }"
            :disabled="selectableFilteredFiles.length === 0"
            @click="handleSelectAllDeletable"
          >
            {{ t('page.filemanage.button_select_all_deletable') }}
          </t-button>
          <t-button
            v-if="selectedRowKeys.length > 0"
            theme="default"
            variant="text"
            :style="{ marginLeft: '4px' }"
            @click="handleClearSelection"
          >
            {{ t('page.filemanage.button_clear_selection') }}
          </t-button>
          <span v-if="selectedRowKeys.length > 0" class="selected-summary">
            {{ t('page.filemanage.selected_summary', { count: selectedFiles.length, size: selectedTotalSizeText }) }}
          </span>
        </div>
        <div class="right-operation-container">
          <t-form ref="searchForm" :data="searchformData" :label-width="300" layout="inline" colon :style="{ marginBottom: '8px' }">
            <t-form-item>
              <t-button theme="primary" @click="getList('refresh')"> {{ t('common.refresh') }} </t-button>
              <t-button theme="default" :style="{ marginLeft: '8px' }" @click="handleReset">
                {{ t('common.reset') }}
              </t-button>
            </t-form-item>
          </t-form>
        </div>
      </t-row>

      <help-block :summary="t('page.filemanage.alert_message')" doc="guide/FileManage" />

      <div class="table-container">
        <t-table
          :columns="columns"
          :data="pagedData"
          :row-key="rowKey"
          vertical-align="top"
          hover
          :selected-row-keys="selectedRowKeys"
          :reserve-selected-row-on-paginate="true"
          :loading="dataLoading"
          :filter-value="filterValue"
          :sort="sortInfo"
          :pagination="tablePagination"
          @select-change="handleSelectChange"
          @page-change="rehandlePageChange"
          @sort-change="handleSortChange"
          @filter-change="handleFilterChange"
        >
          <template #name="{ row }">
            <folder-icon v-if="row.is_dir" style="margin-right: 8px" />
            <file-icon v-else style="margin-right: 8px" />
            <span>{{ row.name }}</span>
          </template>

          <template #size="{ row }">
            <span v-if="!row.is_dir">{{ row.size }}</span>
            <span v-else>-</span>
          </template>

          <template #can_delete="{ row }">
            <t-tag v-if="row.can_delete" theme="success">{{ t('page.filemanage.can_delete') }}</t-tag>
            <t-tag v-else theme="danger">{{ t('page.filemanage.cannot_delete') }}</t-tag>
          </template>

          <template #op="slotProps">
            <a v-if="slotProps.row.can_delete" class="t-button-link" @click="handleClickDelete(slotProps)">{{
              t('common.delete')
            }}</a>
            <span v-else class="t-button-link disabled">{{ t('common.delete') }}</span>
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
    >
    </t-dialog>

    <t-dialog
      v-model:visible="batchConfirmVisible"
      :header="t('page.filemanage.batch_delete_confirm_header')"
      :confirm-btn="{ content: t('common.confirm'), theme: 'danger', loading: batchDeleting }"
      :cancel-btn="{ content: t('common.cancel'), disabled: batchDeleting }"
      :close-on-overlay-click="!batchDeleting"
      :close-btn="!batchDeleting"
      width="560px"
      @confirm="onConfirmBatchDelete"
      @cancel="onCancelBatchDelete"
    >
      <div class="batch-confirm-body">
        <p class="batch-confirm-summary">
          {{ t('page.filemanage.batch_delete_confirm_summary', { count: selectedFiles.length, size: selectedTotalSizeText }) }}
        </p>
        <t-alert
          v-if="hasMainLogSelected"
          theme="warning"
          :message="t('page.filemanage.batch_delete_main_log_warning')"
          style="margin-bottom: 12px"
        />
        <div class="batch-file-list">
          <div v-for="item in selectedFiles" :key="item.id" class="batch-file-item">
            <span class="batch-file-path" :title="item.path">{{ item.path }}</span>
            <span class="batch-file-size">{{ item.size }}</span>
          </div>
        </div>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MessagePlugin } from 'tdesign-vue-next';
import type { PageInfo, TableProps } from 'tdesign-vue-next';
import { FileIcon, FolderIcon } from 'tdesign-icons-vue-next';

import { fileManageBatchDelApi, fileManageDelApi, fileManageListApi } from '@/apis/filemanage';

const { t } = useI18n();

const confirmVisible = ref(false);
const batchConfirmVisible = ref(false);
const batchDeleting = ref(false);
const dataLoading = ref(false);
const originalData = ref<Record<string, any>[]>([]); // 备份原始数据用于搜索和排序
const selectedRowKeys = ref<(string | number)[]>([]);
const searchformData = reactive({
  name: '',
});
// 排序状态 - 默认按文件大小倒序
const sortInfo = ref<{ sortBy: string; descending: boolean }>({
  sortBy: 'size_bytes',
  descending: true,
});
// 过滤状态
const filterValue = ref<Record<string, any>>({});
const rowKey = 'id';
const deleteId = ref('');

const pagination = reactive({
  total: 0,
  current: 1,
  pageSize: 20,
});

const columns = computed<TableProps['columns']>(() => [
  {
    colKey: 'row-select',
    type: 'multiple',
    width: 50,
    fixed: 'left',
    checkProps: ({ row }: { row: Record<string, any> }) => ({
      disabled: !row.can_delete,
    }),
  },
  { align: 'left', width: 100, colKey: 'op', title: t('common.op') },
  {
    title: t('page.filemanage.label_name'),
    align: 'left',
    width: 300,
    ellipsis: true,
    colKey: 'name',
    sorter: true,
    filter: {
      type: 'input',
      resetValue: '',
      props: { placeholder: t('page.filemanage.filter_name_placeholder') },
    },
  },
  {
    title: t('page.filemanage.label_path'),
    align: 'left',
    width: 400,
    ellipsis: true,
    colKey: 'path',
    sorter: true,
    filter: {
      type: 'input',
      resetValue: '',
      props: { placeholder: t('page.filemanage.filter_path_placeholder') },
    },
  },
  { title: t('page.filemanage.label_size'), width: 120, ellipsis: true, colKey: 'size', sorter: true },
  { title: t('page.filemanage.label_size_bytes'), width: 150, ellipsis: true, colKey: 'size_bytes', sorter: true },
  {
    title: t('page.filemanage.label_description'),
    align: 'left',
    width: 300,
    ellipsis: true,
    colKey: 'description',
    sorter: true,
    filter: {
      type: 'input',
      resetValue: '',
      props: { placeholder: t('page.filemanage.filter_description_placeholder') },
    },
  },
  {
    title: t('page.filemanage.label_can_delete'),
    width: 120,
    ellipsis: true,
    colKey: 'can_delete',
    filter: {
      type: 'single',
      list: [
        { label: t('page.filemanage.can_delete'), value: true },
        { label: t('page.filemanage.cannot_delete'), value: false },
      ],
      resetValue: '',
    } as any,
  },
  { title: t('page.filemanage.label_mod_time'), width: 180, ellipsis: true, colKey: 'mod_time', sorter: true },
]);

const confirmBody = computed(() => {
  if (deleteId.value) {
    const fileItem = originalData.value.find((item) => item.id === deleteId.value);
    if (fileItem) {
      return `【${fileItem.path}】`;
    }
  }
  return '';
});

// 计算过滤和排序后的全量数据（纯计算，无副作用）
const filteredAndSortedAll = computed(() => {
  let result = [...originalData.value];

  // 应用表头过滤
  const activeFilters = filterValue.value || {};
  Object.keys(activeFilters).forEach((key) => {
    const filterVal = activeFilters[key];
    if (filterVal !== undefined && filterVal !== '' && filterVal !== null) {
      if (key === 'can_delete') {
        result = result.filter((item) => item[key] === filterVal);
      } else if (typeof filterVal === 'string') {
        const filterTerm = filterVal.toLowerCase();
        result = result.filter((item) => item[key] && item[key].toString().toLowerCase().includes(filterTerm));
      }
    }
  });

  // 应用排序
  if (sortInfo.value.sortBy) {
    const sortBy = sortInfo.value.sortBy;
    const descending = Boolean(sortInfo.value.descending);
    result.sort((a, b) => {
      // 文件大小与字节大小统一按数值排序
      if (sortBy === 'size_bytes' || sortBy === 'size') {
        const aNum = parseInt(a.size_bytes, 10) || 0;
        const bNum = parseInt(b.size_bytes, 10) || 0;
        return descending ? bNum - aNum : aNum - bNum;
      }

      const aVal = a[sortBy];
      const bVal = b[sortBy];

      // 日期类型排序
      if (sortBy === 'mod_time') {
        const aDate = new Date(aVal).getTime() || 0;
        const bDate = new Date(bVal).getTime() || 0;
        return descending ? bDate - aDate : aDate - bDate;
      }

      // 字符串类型排序
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        const comparison = aVal.localeCompare(bVal);
        return descending ? -comparison : comparison;
      }

      if (aVal < bVal) return descending ? 1 : -1;
      if (aVal > bVal) return descending ? -1 : 1;
      return 0;
    });
  }

  return result;
});

// 派生分页配置：总数随过滤结果同步，当前页自动钳位避免越界空白
const tablePagination = computed(() => {
  const total = filteredAndSortedAll.value.length;
  const pageSize = pagination.pageSize || 20;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, pagination.current || 1), maxPage);
  return {
    ...pagination,
    pageSize,
    current,
    total,
  };
});

// 当前页展示数据
const pagedData = computed(() => {
  const start = (tablePagination.value.current - 1) * tablePagination.value.pageSize;
  const end = start + tablePagination.value.pageSize;
  return filteredAndSortedAll.value.slice(start, end);
});

// 当前筛选结果中所有可删除的文件
const selectableFilteredFiles = computed(() => filteredAndSortedAll.value.filter((item) => item.can_delete));

// 当前已勾选的文件对象列表（仅保留可删除文件）
const selectedFiles = computed(() => {
  if (!selectedRowKeys.value.length) {
    return [];
  }
  const selectedSet = new Set(selectedRowKeys.value);
  return originalData.value.filter((item) => item.can_delete && selectedSet.has(item.id));
});

// 已选文件总字节数格式化展示
const selectedTotalSizeText = computed(() => {
  const totalBytes = selectedFiles.value.reduce((sum, item) => sum + (parseInt(item.size_bytes, 10) || 0), 0);
  return formatFileSize(totalBytes);
});

// 已选文件中是否包含主日志数据库 local_log.db
const hasMainLogSelected = computed(() => selectedFiles.value.some((item) => item.name === 'local_log.db'));

watch(
  () => filteredAndSortedAll.value.length,
  (newTotal) => {
    const pageSize = pagination.pageSize || 20;
    const maxPage = Math.max(1, Math.ceil(newTotal / pageSize));
    if (pagination.current > maxPage) {
      pagination.current = maxPage;
    }
  },
);

onMounted(() => {
  getList('all');
});

async function getList(type: string) {
  dataLoading.value = true;
  try {
    const params: Record<string, any> = {
      is_force: false,
    };
    // 如果是刷新操作，添加 is_force 参数
    if (type === 'refresh') {
      params.is_force = true;
    }

    const { data } = await fileManageListApi(params);
    originalData.value = data.files || [];
    pagination.total = data.total;
    selectedRowKeys.value = [];
  } catch (e) {
    console.log(e);
  } finally {
    dataLoading.value = false;
  }
}

// 重置搜索
function handleReset() {
  searchformData.name = '';
  filterValue.value = {};
  sortInfo.value = {
    sortBy: 'size_bytes',
    descending: true,
  };
  pagination.current = 1;
  selectedRowKeys.value = [];
}

// 处理排序变化
function handleSortChange(sorter: any) {
  sortInfo.value = {
    sortBy: sorter?.sortBy || '',
    descending: Boolean(sorter?.descending),
  };
  pagination.current = 1;
}

// 处理过滤变化（自动裁剪已隐藏在筛选结果外的勾选项，防止静默误删）
function handleFilterChange(val: Record<string, any>) {
  filterValue.value = val || {};
  pagination.current = 1;
  nextTick(() => {
    const visibleDeletableIds = new Set(selectableFilteredFiles.value.map((item) => item.id));
    selectedRowKeys.value = selectedRowKeys.value.filter((id) => visibleDeletableIds.has(id));
  });
}

// 表格多选变化（防御性过滤，仅保留 can_delete=true 的文件 ID）
function handleSelectChange(value: (string | number)[]) {
  const deletableIds = new Set(originalData.value.filter((item) => item.can_delete).map((item) => item.id));
  selectedRowKeys.value = (value || []).filter((id) => deletableIds.has(id));
}

// 一键选中当前筛选结果中全部可删除文件（跨页）
function handleSelectAllDeletable() {
  selectedRowKeys.value = selectableFilteredFiles.value.map((item) => item.id);
}

// 清空已选
function handleClearSelection() {
  selectedRowKeys.value = [];
}

// 打开批量删除确认弹窗
function handleClickBatchDelete() {
  if (!selectedFiles.value.length) {
    return;
  }
  batchConfirmVisible.value = true;
}

async function onConfirmBatchDelete() {
  const ids = selectedFiles.value.map((item) => item.id as string);
  if (!ids.length || batchDeleting.value) {
    return;
  }
  batchDeleting.value = true;
  try {
    const res: any = await fileManageBatchDelApi({ ids });
    const result = (res && res.data) || {};
    const deletedCount = result.deleted_count || 0;
    const failedCount = result.failed_count || 0;
    const failedItems: any[] = result.failed_items || [];
    if (failedCount > 0) {
      const details = failedItems
        .slice(0, 3)
        .map((item) => `${item.path || item.name || item.id}(${item.reason})`)
        .join('；');
      MessagePlugin.warning(
        t('page.filemanage.batch_delete_partial', {
          deleted: deletedCount,
          failed: failedCount,
          details: failedItems.length > 3 ? `${details}...` : details,
        }),
      );
    } else {
      MessagePlugin.success(t('page.filemanage.batch_delete_success', { count: deletedCount || ids.length }));
    }
    batchConfirmVisible.value = false;
    selectedRowKeys.value = [];
    await getList('all');
  } catch (e) {
    console.log(e);
    MessagePlugin.error(t('page.filemanage.batch_delete_failed'));
  } finally {
    batchDeleting.value = false;
  }
}

function onCancelBatchDelete() {
  if (batchDeleting.value) {
    return;
  }
  batchConfirmVisible.value = false;
}

function formatFileSize(size: number | string) {
  const num = Number(size) || 0;
  const unit = 1024;
  if (num < unit) {
    return `${num} B`;
  }
  let div = unit;
  let exp = 0;
  for (let n = Math.floor(num / unit); n >= unit && exp < 5; n = Math.floor(n / unit)) {
    div *= unit;
    exp += 1;
  }
  return `${(num / div).toFixed(1)} ${'KMGTPE'[exp]}B`;
}

function rehandlePageChange(curr: PageInfo) {
  if (curr.pageSize !== pagination.pageSize) {
    pagination.pageSize = curr.pageSize;
    pagination.current = 1;
  } else {
    pagination.current = curr.current;
  }
}

function handleClickDelete({ row }: { row: Record<string, any> }) {
  deleteId.value = row.id;
  confirmVisible.value = true;
}

function onConfirmDelete() {
  if (deleteId.value) {
    deleteFile(deleteId.value);
    confirmVisible.value = false;
  }
}

async function deleteFile(id: string) {
  try {
    await fileManageDelApi({ id });
    MessagePlugin.success(t('page.filemanage.delete_success'));
    getList('all');
  } catch (e) {
    console.log(e);
    MessagePlugin.error(t('page.filemanage.delete_failed'));
  }
}

function onCancel() {
  confirmVisible.value = false;
  deleteId.value = '';
}
</script>

<style scoped>
.list-card-container {
  padding: 20px;
}

.table-container {
  margin-top: 20px;
}

.search-input {
  width: 200px;
}

.disabled {
  color: #ccc;
  cursor: not-allowed;
}

.left-operation-container {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.selected-summary {
  margin-left: 12px;
  font-size: 13px;
  color: var(--td-text-color-secondary, #666);
}

.batch-confirm-summary {
  margin: 0 0 12px;
  line-height: 1.6;
}

.batch-file-list {
  max-height: 240px;
  overflow-y: auto;
  border: 1px solid var(--td-component-border, #e7e7e7);
  border-radius: 4px;
  padding: 6px 10px;
  background: var(--td-bg-color-secondarycontainer, #f9f9f9);
}

.batch-file-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 0;
  font-size: 12px;
  border-bottom: 1px dashed var(--td-component-border, #eee);
}

.batch-file-item:last-child {
  border-bottom: none;
}

.batch-file-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 12px;
}

.batch-file-size {
  flex-shrink: 0;
  color: var(--td-text-color-secondary, #888);
}
</style>
