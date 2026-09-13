<script setup lang="ts">
import { useI18n } from '@/locales'

/**
 * Phase 6.6.2：Hero 产品演示窗口（SQL → ER）。
 * 左侧为编辑器「school」示例的真实 SQL 片段（静态文本 + 手工高亮，
 * 不引入编辑器 bundle）；右侧为真实编辑器输出截图裁切（demo-er-only.webp，
 * phase66 实拍）。禁止虚构 ER 图与伪造 SQL。
 */
const { t } = useI18n()

interface Segment {
  text: string
  cls?: 'kw' | 'type' | 'str' | 'num'
}

/** 真实示例源（config/examples.ts · SQL_EXAMPLES#school）的节选展示 */
const SQL_LINES: Segment[][] = [
  [{ text: 'CREATE TABLE', cls: 'kw' }, { text: ' teachers (' }],
  [
    { text: '  id ' },
    { text: 'BIGINT UNSIGNED', cls: 'type' },
    { text: ' ' },
    { text: 'NOT NULL', cls: 'kw' },
    { text: ' ' },
    { text: 'AUTO_INCREMENT', cls: 'type' },
    { text: ',' },
  ],
  [
    { text: '  name ' },
    { text: 'VARCHAR(40)', cls: 'type' },
    { text: ' ' },
    { text: 'NOT NULL', cls: 'kw' },
    { text: ' ' },
    { text: 'COMMENT', cls: 'kw' },
    { text: ' ' },
    { text: "'姓名'", cls: 'str' },
    { text: ',' },
  ],
  [
    { text: '  title ' },
    { text: 'ENUM', cls: 'type' },
    { text: '(' },
    { text: "'助教'", cls: 'str' },
    { text: ', ' },
    { text: "'讲师'", cls: 'str' },
    { text: ', ' },
    { text: "'副教授'", cls: 'str' },
    { text: ', ' },
    { text: "'教授'", cls: 'str' },
    { text: ') ' },
    { text: 'DEFAULT', cls: 'kw' },
    { text: ' ' },
    { text: "'讲师'", cls: 'str' },
    { text: ',' },
  ],
  [{ text: '  ' }, { text: 'PRIMARY KEY', cls: 'kw' }, { text: ' (id)' }],
  [
    { text: ') ' },
    { text: 'COMMENT', cls: 'kw' },
    { text: '=' },
    { text: "'教师'", cls: 'str' },
    { text: ';' },
  ],
  [{ text: '' }],
  [{ text: 'CREATE TABLE', cls: 'kw' }, { text: ' courses (' }],
  [
    { text: '  id ' },
    { text: 'BIGINT UNSIGNED', cls: 'type' },
    { text: ' ' },
    { text: 'NOT NULL', cls: 'kw' },
    { text: ' ' },
    { text: 'AUTO_INCREMENT', cls: 'type' },
    { text: ',' },
  ],
  [
    { text: '  code ' },
    { text: 'VARCHAR(20)', cls: 'type' },
    { text: ' ' },
    { text: 'NOT NULL', cls: 'kw' },
    { text: ' ' },
    { text: 'COMMENT', cls: 'kw' },
    { text: ' ' },
    { text: "'课程编号'", cls: 'str' },
    { text: ',' },
  ],
  [
    { text: '  credit ' },
    { text: 'DECIMAL(3,1)', cls: 'type' },
    { text: ' ' },
    { text: 'NOT NULL', cls: 'kw' },
    { text: ' ' },
    { text: 'DEFAULT', cls: 'kw' },
    { text: ' ' },
    { text: '2.0', cls: 'num' },
    { text: ',' },
  ],
  [
    { text: '  teacher_id ' },
    { text: 'BIGINT UNSIGNED', cls: 'type' },
    { text: ' ' },
    { text: 'NOT NULL', cls: 'kw' },
    { text: ',' },
  ],
  [
    { text: '  ' },
    { text: 'PRIMARY KEY', cls: 'kw' },
    { text: ' (id), ' },
    { text: 'UNIQUE KEY', cls: 'kw' },
    { text: ' uk_code (code),' },
  ],
  [
    { text: '  ' },
    { text: 'CONSTRAINT', cls: 'kw' },
    { text: ' fk_course_teacher ' },
    { text: 'FOREIGN KEY', cls: 'kw' },
    { text: ' (teacher_id)' },
  ],
  [{ text: '    ' }, { text: 'REFERENCES', cls: 'kw' }, { text: ' teachers (id)' }],
  [
    { text: ') ' },
    { text: 'COMMENT', cls: 'kw' },
    { text: '=' },
    { text: "'课程'", cls: 'str' },
    { text: ';' },
  ],
]
</script>

<template>
  <figure class="demo">
    <div class="demo__window">
      <div class="demo__chrome" aria-hidden="true">
        <span class="demo__dot demo__dot--r" />
        <span class="demo__dot demo__dot--y" />
        <span class="demo__dot demo__dot--g" />
        <span class="demo__file">school.sql</span>
        <span class="demo__arrow">→</span>
        <span class="demo__file demo__file--out">er.dg</span>
      </div>

      <div class="demo__body">
        <div class="demo__pane demo__pane--sql">
          <p class="demo__pane-label">{{ t.home.demoSqlLabel }}</p>
          <pre
            class="demo__code"
          ><code><span v-for="(line, i) in SQL_LINES" :key="i"><template v-for="(seg, j) in line" :key="j"><span v-if="seg.cls" :class="`demo__tok demo__tok--${seg.cls}`">{{ seg.text }}</span><template v-else>{{ seg.text }}</template></template>{{ i < SQL_LINES.length - 1 ? '\n' : '' }}</span></code></pre>
          <span class="demo__fade" aria-hidden="true" />
        </div>

        <div class="demo__pane demo__pane--er">
          <p class="demo__pane-label">{{ t.home.demoErLabel }}</p>
          <div class="demo__canvas">
            <img
              src="/brand/demo-er-only.webp"
              :alt="t.home.demoAlt"
              width="640"
              height="207"
              loading="eager"
              fetchpriority="high"
              decoding="async"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Phase 6.6.3（C1）：标注移出窗口——去「容器包容器」，脚注直接落在版面上 -->
    <figcaption class="demo__caption">
      {{ t.home.demoCaption }}
    </figcaption>
  </figure>
</template>

<style scoped>
.demo {
  position: relative;
  z-index: 1;
  margin: 0;
  display: grid;
  gap: 10px;
}

.demo__window {
  display: grid;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  background: rgba(13, 15, 20, 0.82);
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.42);
  overflow: hidden;
}

.demo__chrome {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.demo__dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
}

.demo__dot--r {
  background: rgba(255, 95, 86, 0.8);
}

.demo__dot--y {
  background: rgba(242, 184, 75, 0.8);
}

.demo__dot--g {
  background: rgba(47, 179, 160, 0.8);
}

.demo__file {
  margin-left: 8px;
  font-family: var(--ds-font-mono);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.55);
}

.demo__file--out {
  margin-left: 0;
}

.demo__arrow {
  margin: 0 8px;
  font-family: var(--ds-font-mono);
  font-size: 11px;
  color: rgba(47, 179, 160, 0.9);
}

.demo__body {
  display: grid;
  grid-template-columns: 1.12fr 1fr;
  min-width: 0;
}

.demo__pane {
  min-width: 0;
  padding: 12px 14px 14px;
}

.demo__pane--sql {
  position: relative;
}

.demo__pane-label {
  margin: 0 0 8px;
  font-family: var(--ds-font-mono);
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.4);
}

.demo__code {
  margin: 0;
  font-family: var(--ds-font-mono);
  font-size: 11px;
  line-height: 1.75;
  color: rgba(230, 233, 240, 0.88);
  white-space: pre;
  overflow: hidden;
}

.demo__tok--kw {
  color: #7d9bff;
}

.demo__tok--type {
  color: #2fb3a0;
}

.demo__tok--str {
  color: #e8a33d;
}

.demo__tok--num {
  color: #d2a6ff;
}

/* 底部渐隐：SQL 为真实源节选，长内容自然淡出而非伪造截断标记 */
.demo__fade {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 56px;
  background: linear-gradient(to bottom, transparent, rgba(13, 15, 20, 0.96));
  pointer-events: none;
}

.demo__canvas {
  display: grid;
  place-items: center;
  padding: 10px;
  border-radius: 8px;
  background-color: rgba(255, 255, 255, 0.03);
  background-image: radial-gradient(rgba(255, 255, 255, 0.13) 1px, transparent 1px);
  background-size: 14px 14px;
}

.demo__canvas img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 4px;
}

/* 标注直接落在版面（窗口外），不再是窗口内的又一格 */
.demo__caption {
  font-family: var(--ds-font-mono);
  font-size: 10.5px;
  text-align: right;
  color: rgba(255, 255, 255, 0.42);
}

@media (max-width: 880px) {
  .demo__body {
    grid-template-columns: 1fr;
  }

  .demo__pane--sql {
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .demo__code {
    font-size: 10px;
    max-height: 148px;
  }

  .demo__fade {
    height: 40px;
  }
}
</style>
