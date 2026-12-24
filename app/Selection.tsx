import { useLayoutEffect, useRef } from 'react'

// Keep a single highlight behind the actual control. The button owns focus,
// hit testing and pressed state, even if a previous transition is interrupted.
export function Selection({ index }: { index: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const marker = ref.current
    const group = marker?.parentElement
    if (!marker || !group) return
    const buttons = group.querySelectorAll(':scope > button')
    const active = buttons[index]
    const place = () => {
      const { left, width } = active.getBoundingClientRect()
      marker.style.width = width + 'px'
      marker.style.transform = 'translateX(' + (left - group.getBoundingClientRect().left) + 'px)'
    }
    place()
    // Labels can resize after fonts load, on reflow or with browser zoom.
    const resize = new ResizeObserver(place)
    resize.observe(group)
    for (const button of buttons) resize.observe(button)
    return () => resize.disconnect()
  }, [index])
  return <span aria-hidden="true" ref={ref} className="selection" />
}
