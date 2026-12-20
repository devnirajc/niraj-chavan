/**
 * JSON for inlining in a <script> element. `<` is escaped so that text such
 * as `</script>` in an article title can't close the element early.
 */
export const jsonForScript = (data: unknown): string => JSON.stringify(data).replace(/</g, '\\u003c');
