function escape(value) {
  return /[",\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value
}

export function csv(rows) {
  return [...rows].sort((a, b) => a.key.localeCompare(b.key))
    .map(row => [row.key, row.value].map(escape).join(',')).join('\n')
}
