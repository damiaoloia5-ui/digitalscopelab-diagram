/**
 * PNG 光栅化缩放策略：默认 2x；超大画布按浏览器画布上限自动降档，
 * 保证巨型图仍能导出（低倍率）而不是超出上限后 toBlob 返回 null 静默失败。
 *
 * Chromium 系画布上限：单边 16384、总面积 16384²（2^28 像素）。
 */
export const PNG_BASE_SCALE = 2

const MAX_DIMENSION = 16384
const MAX_AREA = 16384 * 16384

/** 缩放下限：再小的图也没必要导出（超过此界限属于异常文档，应由调用方报错） */
export const PNG_MIN_SCALE = 0.1

export function pngScaleFor(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return PNG_BASE_SCALE
  }
  const byDimension = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height)
  const byArea = Math.sqrt(MAX_AREA / (width * height))
  return Math.max(PNG_MIN_SCALE, Math.min(PNG_BASE_SCALE, byDimension, byArea))
}
