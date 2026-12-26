import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type PressableInstance, type ScrollViewInstance, type ViewInstance } from 'react-native';

import { confirm } from '@/components/dialogs';
import { afterDrawn } from '@/hooks/after-drawn';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import type { Field } from './draft';

/** Asks before unsaved times are lost, and leaves once they are saved. */
export function useLeaving(dirty: boolean, onSaved: () => void) {
  const { t } = useLocale();
  const [saved, setSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leaveSafely = (go: () => void) =>
    confirm({
      title: t('editor.discard.title'), body: t('editor.discard.body'), destructive: true,
      confirm: t('editor.discard.confirm'), cancel: t('editor.discard.stay'), onConfirm: go,
    });
  usePreventRemove(dirty && !saved && !leaving, ({ repeat }) =>
    leaveSafely(() => {
      setLeaving(true);
      afterDrawn(repeat);
    }),
  );
  // After the guard above has been lifted, not in the same step.
  useEffect(() => {
    if (saved) afterDrawn(onSaved);
  }, [saved, onSaved]);
  return { leaveSafely, markSaved: () => setSaved(true) };
}

/** While the pad is up there is room for a few rows only, so the time being filled in is kept in view. */
export function useFieldInView(activeField: Field | null) {
  const scroller = useRef<ScrollViewInstance>(null);
  const cells = useRef(new Map<Field, PressableInstance>());
  const content = useRef<ViewInstance>(null);
  const [viewport, setViewport] = useState(0);
  useEffect(() => {
    const cell = activeField && cells.current.get(activeField);
    if (!cell || !content.current || viewport === 0) return;
    cell.measureLayout(content.current, (_x, y, _w, height) =>
      scroller.current?.scrollTo({ y: Math.max(0, y + height + spacing.xl - viewport), animated: true }),
    );
  }, [activeField, viewport]);
  // Closing the pad hands a screen reader back to the time it was filling in.
  const lastField = useRef<Field | null>(null);
  useEffect(() => {
    const cell = !activeField && lastField.current && cells.current.get(lastField.current);
    if (cell) AccessibilityInfo.sendAccessibilityEvent(cell, 'focus');
    lastField.current = activeField;
  }, [activeField]);
  const cellRef = (field: Field) => (node: PressableInstance | null) => {
    if (node) cells.current.set(field, node);
    else cells.current.delete(field);
  };
  return { scroller, content, onViewport: setViewport, cellRef, toTop: () => scroller.current?.scrollTo({ y: 0, animated: true }) };
}
