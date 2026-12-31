import { ref } from 'vue'

export function useDropHighlight() {
  const dragging = ref(false)

  function onDragLeave(event: DragEvent) {
    // Moving between children of the target is still the same drag.
    if (event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget)) return
    dragging.value = false
  }

  return { dragging, onDragLeave }
}
