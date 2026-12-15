import { css } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import {
  Button,
  Field,
  IconButton,
  Portal,
  Stack,
  TagsInput,
  TextArea,
  usePanelContext,
  useStyles2,
} from '@grafana/ui';
import { cursorTransform } from 'lib/components/tooltip/placement';
import { formatDraftTime, toAnnotationEvent } from 'lib/grafana/annotationDraft';
import React, { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { type PlacedAnnotationDraft } from '../hooks/useAnnotationGestures';
import { AnnotationFormHostContext, HOSTED_FORM_WIDTH_PX } from './annotationFormHostContext';
import { AnnotationTagsContext } from './annotationTagsContext';
import { AnnotationTagsSelect } from './AnnotationTagsSelect';

interface Props {
  draft: PlacedAnnotationDraft;
  timeZone?: TimeZone;
  /** Closes the editor: on save, cancel, Escape or a click out of it. */
  dismiss: () => void;
}

/** The data attribute of the editor root, for tests and browser probes. */
export const ANNOTATION_EDITOR_ATTR = 'data-echarts-annotation-editor';

/**
 * The "Add annotation" and "Edit annotation" form, as core's `AnnotationEditor`: a required description and tags.
 * Save sends the event to `PanelContext.onAnnotationCreate`, or to `PanelContext.onAnnotationUpdate` for a draft
 * with `saved`, and the dashboard stores it. If the save
 * fails, the form stays open and shows the error.
 *
 * Differences from core: core `TagFilter` is not exported. With a tag search in `AnnotationTagsContext` (the
 * Grafana panel), `AnnotationTagsSelect` suggests the existing tags. With no search (the standalone renderer),
 * `TagsInput` takes free text only. The form opens at the cursor, not under the plot.
 *
 * With a host in `AnnotationFormHostContext` (the standalone renderer), a press out of the form does not close it,
 * and nothing closes it while a save is busy.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/annotations/AnnotationEditor.tsx
 * https://developers.grafana.com/ui/latest/index.html?path=/docs/inputs-tagsinput--docs
 */
export const AnnotationEditor: React.FC<Props> = ({ draft, timeZone, dismiss }) => {
  const styles = useStyles2(getStyles);
  const { onAnnotationCreate, onAnnotationUpdate } = usePanelContext();
  const searchTags = useContext(AnnotationTagsContext);
  const tagsId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [description, setDescription] = useState(draft.saved?.description ?? '');
  const [tags, setTags] = useState<string[]>(draft.saved?.tags ?? []);
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  // The message of a failed save. Core keeps the error of `useAsyncFn` in state, and the form
  // stays open.
  const [saveError, setSaveError] = useState<string | null>(null);
  const host = useContext(AnnotationFormHostContext);
  const close = host !== undefined && saving ? ignore : dismiss;
  // The form as text, and the form of the last save, to know if the user changed it after the save.
  const form = JSON.stringify([draft.from, draft.to, description, tags]);
  const savedForm = useRef<string | null>(null);
  // A save that succeeds after its timeout closes the form only if the user did not change it.
  useEffect(
    () => host?.onLateSave(() => (form === savedForm.current ? dismiss() : setSaveError(null))),
    [host, form, dismiss]
  );

  // Placed as the tooltip, beside the cursor, and flipped at the window edges.
  useLayoutEffect(() => {
    const dom = rootRef.current;
    if (dom == null) {
      return;
    }
    const place = () =>
      (dom.style.transform = cursorTransform(draft.position, { width: dom.offsetWidth, height: dom.offsetHeight }));
    place();
    // The editor grows when the user adds tags. Place it again, so that it stays in the viewport.
    // https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(place);
    observer.observe(dom);
    return () => observer.disconnect();
  }, [draft.position]);

  // A press out of the editor or Escape closes it, as core (`useClickAway`). With a host, only Escape closes it.
  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (host === undefined && event.target instanceof Node && !inEditor(rootRef.current, event.target)) {
        close();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [close, host]);

  const onSave = async () => {
    if (description.trim() === '') {
      setInvalid(true);
      return;
    }
    savedForm.current = form;
    setSaving(true);
    setSaveError(null);
    try {
      // The type says `void`, but the dashboard returns a promise; wait for it as core.
      const event = toAnnotationEvent(draft, { description, tags });
      await (draft.saved ? onAnnotationUpdate?.({ ...event, id: draft.saved.id }) : onAnnotationCreate?.(event));
      dismiss();
    } catch (error) {
      setSaveError(error instanceof Error && error.message !== '' ? error.message : 'Failed to save the annotation');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Portal>
      <div
        ref={rootRef}
        className={styles.editor}
        style={host === undefined ? undefined : { width: HOSTED_FORM_WIDTH_PX }}
        {...{ [ANNOTATION_EDITOR_ATTR]: '' }}
      >
        <div className={styles.header}>
          <Stack justifyContent="space-between" alignItems="center">
            {/* In a narrow form, the time of a range goes below the title. */}
            <Stack gap={0} columnGap={1} wrap="wrap" width="100%" justifyContent="space-between" alignItems="center">
              <div style={{ whiteSpace: 'nowrap' }}>{draft.saved ? 'Edit annotation' : 'Add annotation'}</div>
              <div>{formatDraftTime(draft, timeZone)}</div>
            </Stack>
            <IconButton aria-label="Close" name="times" onClick={close} />
          </Stack>
        </div>
        {/* Save is a click, not a submit: a sandboxed iframe with no `allow-forms` blocks the submit of a form.
            https://developer.mozilla.org/en-US/docs/Web/HTML/Element/iframe#sandbox */}
        <form onSubmit={(event) => event.preventDefault()}>
          <div className={styles.content}>
            <Field label="Description" invalid={invalid} error={invalid ? 'Annotation description is required' : ''}>
              <TextArea
                autoFocus
                className={styles.textarea}
                value={description}
                onChange={(event) => {
                  setDescription(event.currentTarget.value);
                  setInvalid(false);
                }}
              />
            </Field>
            <Field label="Tags" htmlFor={tagsId}>
              {searchTags === undefined ? (
                <TagsInput id={tagsId} placeholder="Add tags" tags={tags} onChange={setTags} />
              ) : (
                <AnnotationTagsSelect id={tagsId} tags={tags} onChange={setTags} searchTags={searchTags} />
              )}
            </Field>
          </div>
          <div className={styles.footer}>
            {saveError != null && (
              <div role="alert" className={styles.error}>
                {saveError}
              </div>
            )}
            <Stack justifyContent="flex-end">
              <Button size="sm" variant="secondary" fill="outline" onClick={close}>
                Cancel
              </Button>
              <Button size="sm" disabled={saving} onClick={onSave}>
                {saving ? 'Saving' : 'Save'}
              </Button>
            </Stack>
          </div>
        </form>
      </div>
    </Portal>
  );
};

const ignore = () => {};

/**
 * True if `target` is in the editor, or in a menu that an input of the editor controls. The tags menu opens in
 * a portal, so a press on a suggestion must not close the editor.
 * https://www.w3.org/TR/wai-aria-1.2/#aria-controls
 */
function inEditor(root: HTMLElement | null, target: Node): boolean {
  if (root == null) {
    return false;
  }
  if (root.contains(target)) {
    return true;
  }
  return Array.from(root.querySelectorAll('[aria-controls]')).some((el) => {
    const menuId = el.getAttribute('aria-controls');
    return menuId != null && menuId !== '' && document.getElementById(menuId)?.contains(target) === true;
  });
}

// Core `AnnotationEditor` styles, and fixed placement as the tooltip.
const getStyles = (theme: GrafanaTheme2) => ({
  editor: css({
    position: 'fixed',
    top: 0,
    left: 0,
    zIndex: theme.zIndex.tooltip,
    background: theme.colors.background.elevated,
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z3,
    userSelect: 'text',
    width: 460,
  }),
  header: css({
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    padding: theme.spacing(0.5, 1),
    fontWeight: theme.typography.fontWeightBold,
    fontSize: theme.typography.fontSize,
    color: theme.colors.text.primary,
  }),
  content: css({
    padding: theme.spacing(1),
  }),
  footer: css({
    borderTop: `1px solid ${theme.colors.border.weak}`,
    padding: theme.spacing(1),
  }),
  error: css({
    color: theme.colors.error.text,
    fontSize: theme.typography.bodySmall.fontSize,
    paddingBottom: theme.spacing(1),
  }),
  textarea: css({
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
  }),
});
