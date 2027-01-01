import type { TableName, Tables } from './listening/index'

const asList = (found: number | readonly number[] | undefined): readonly number[] => (typeof found === 'number' ? [found] : found ?? [])

export function tablesInMax(prefix: string): Tables {
  const known: Partial<Record<TableName, Buffer>> = {}
  const bufferOf = (table: TableName) => known[table] = known[table] ?? new Buffer(`${prefix}-${table}`)
  return {
    makeEmpty: (table, frames, channels) => {
      const buffer = bufferOf(table)
      buffer.send('sizeinsamps', frames, channels)
      buffer.send('clear')
    },
    read: (table, channel, fromFrame, count) => asList(bufferOf(table).peek(channel + 1, fromFrame, count)),
    write: (table, channel, fromFrame, values) => { bufferOf(table).poke(channel + 1, fromFrame, values.slice()) },
  }
}
