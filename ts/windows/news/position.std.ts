// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

const WINDOW_MARGIN = 8;

type SizeType = Readonly<{ width: number; height: number }>;
type RectangleType = SizeType & Readonly<{ x: number; y: number }>;

// Where the widget goes to be next to the tray icon and inside the screen
export function getWidgetPosition(
  icon: RectangleType,
  workArea: RectangleType,
  size: SizeType
): { x: number; y: number } {
  const minX = workArea.x + WINDOW_MARGIN;
  const maxX = workArea.x + workArea.width - size.width - WINDOW_MARGIN;
  const x = Math.round(icon.x + icon.width / 2 - size.width / 2);

  const isIconInLowerHalf =
    icon.y + icon.height / 2 > workArea.y + workArea.height / 2;
  const minY = workArea.y + WINDOW_MARGIN;
  const maxY = workArea.y + workArea.height - size.height - WINDOW_MARGIN;
  // The taskbar may hide itself, and then the work area includes it
  const y = isIconInLowerHalf
    ? icon.y - size.height - WINDOW_MARGIN
    : icon.y + icon.height + WINDOW_MARGIN;

  return {
    x: Math.max(minX, Math.min(x, maxX)),
    y: Math.max(minY, Math.min(Math.round(y), maxY)),
  };
}
