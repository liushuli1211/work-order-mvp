/** Field-level constraints, independent of the future import adapter. */
export function identifier(value: unknown): string {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Math.abs(value) >= 1e15) throw Error('编号精度可能已丢失')
    throw Error('数字单元格无法核对前导零，请提供文本编号')
  }
  if (typeof value !== 'string' || !value.trim()) throw Error('缺少文本编号')
  return value
}

export function period(value: string): string {
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(value)) throw Error('年月格式应为 YYYYMM')
  return value
}

/** Public orders are identified by the complete order number, including leading zeroes. */
export function identify(orderNumber:unknown) {
  if(typeof orderNumber!=='string'||!orderNumber.trim())return {kind:'UNRESOLVED',reason:'缺订单号'} as const
  if(orderNumber.trim()!==orderNumber||/[*＊]/.test(orderNumber))
    return {kind:'UNRESOLVED',reason:'订单号含首尾空白或脱敏字符，无法识别订单'} as const
  return {kind:'ORDER',key:orderNumber} as const
}
