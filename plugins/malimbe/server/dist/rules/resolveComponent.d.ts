/** Phrase groups in priority order: the first group that matches wins. */
export declare const COMPONENT_PHRASES: ReadonlyArray<readonly [readonly string[], string]>;
/** Best match for a phrase a person will confirm (the guided view). */
export declare function suggestComponent(text: string): string | undefined;
/** Resolve the `component` argument: a catalog name, or everyday words for one. */
export declare function resolveComponentName(component: string): string | undefined;
/**
 * Infer a component from a free-text task. Returns one only when the task
 * names a single composite pattern: "a searchable dropdown" is a combobox, but
 * "a settings page with tabs and a date picker" stays general, because one
 * component's contract would hide the other's.
 */
export declare function inferComponentFromTask(task: string): string | undefined;
