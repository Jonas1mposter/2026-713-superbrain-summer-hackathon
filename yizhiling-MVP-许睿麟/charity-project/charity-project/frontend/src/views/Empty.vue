<template>
  <div class="empty-page">
    <van-empty :description="description" />
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ description?: string }>(), {
  description: '暂无内容',
})
</script>

<style scoped>
.empty-page {
  padding: 40px 0;
}
</style>
