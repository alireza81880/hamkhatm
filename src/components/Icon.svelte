<script lang="ts">
  interface Props {
    name: string;
    size?: number;
    class?: string;
    /** Turns the closed body shapes solid (used for the active bottom-nav tab). */
    filled?: boolean;
  }
  let { name, size = 20, class: className = '', filled = false }: Props = $props();

  // Every icon lives in src/icons/<object>.svg (see ICONS.md). Raw imports keep them inline so
  // `currentColor` and the CSS fill for active states work without an SVG loader.
  const modules = import.meta.glob('../icons/*.svg', {
    eager: true,
    query: '?raw',
    import: 'default'
  }) as Record<string, string>;

  const icons: Record<string, string> = {};
  for (const [path, raw] of Object.entries(modules)) {
    const key = path.slice(path.lastIndexOf('/') + 1).replace(/\.svg$/, '');
    icons[key] = raw;
  }

  const markup = $derived(icons[name] ?? '');
</script>

<span
  class={['ui-icon', filled && 'ui-icon--filled', className]}
  style="width: {size}px; height: {size}px;"
  aria-hidden="true"
>
  {@html markup}
</span>
