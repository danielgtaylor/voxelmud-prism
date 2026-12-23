import { isAccent, isAudio, isPart, oscIndex, partIndex, sources, type Route } from './rack.ts'

export const bandColor = (id: number) =>
  isPart(id)
    ? ['#f2a9ff', '#ffb086', '#76dcff', '#b8f884', '#d4adff'][partIndex(id)]
    : oscIndex(id) >= 0
      ? ['#be98ff', '#ff93cd', '#64e5d2', '#ffbb66', '#88bcff', '#ffc7c7', '#8ad47e', '#f7dd6a'][
          oscIndex(id)
        ]
      : id === 0
        ? '#b4b5c4'
        : !isAudio(id)
          ? '#c9fa7d'
          : isAccent(id)
            ? '#ffae86'
            : [10, 11, 12, 13, 14, 15, 18].includes(id)
              ? '#e9afff'
              : '#72e4ff'

// A scene may have only its B slot connected. Keep the original slot and
// link alongside the display data even when the buttons change order.
export function sliderSources(route: Route) {
  return [route, route.secondary].flatMap((link, slot) => link.band ? [{
    link, slot, label: sources[link.band], color: bandColor(link.band),
    depth: link.depth, bipolar: oscIndex(link.band) >= 0,
  }] : [])
}
