'use client';

import '@mdxeditor/editor/style.css';
import { useEffect, useMemo, useRef } from 'react';
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CodeToggle,
  CreateLink,
  DiffSourceToggleWrapper,
  InsertCodeBlock,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  Separator,
  UndoRedo,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  headingsPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  type MDXEditorMethods,
} from '@mdxeditor/editor';
import { useTheme } from '@/components/theme/ThemeProvider';

export interface RichMdxEditorProps {
  markdown: string;
  diffMarkdown?: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
}

const CODE_BLOCK_LANGUAGES: Record<string, string> = {
  typescript: 'TypeScript',
  ts: 'TypeScript',
  tsx: 'TSX',
  javascript: 'JavaScript',
  js: 'JavaScript',
  jsx: 'JSX',
  json: 'JSON',
  bash: 'Bash',
  sh: 'Shell',
  css: 'CSS',
  html: 'HTML',
  sql: 'SQL',
  yaml: 'YAML',
  python: 'Python',
  md: 'Markdown',
  mdx: 'MDX',
  '': 'Plain Text',
};

export function RichMdxEditor({
  markdown,
  diffMarkdown,
  onChange,
  placeholder = 'Start writing your MDX documentation...',
}: RichMdxEditorProps) {
  const { theme } = useTheme();
  const editorRef = useRef<MDXEditorMethods>(null);
  const lastEmittedRef = useRef<string>(markdown);

  // Sync external updates (e.g., restoring a revision from History Drawer)
  useEffect(() => {
    if (markdown !== lastEmittedRef.current) {
      lastEmittedRef.current = markdown;
      editorRef.current?.setMarkdown(markdown);
    }
  }, [markdown]);

  const plugins = useMemo(
    () => [
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3, 4] }),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      tablePlugin(),
      codeBlockPlugin({ defaultCodeBlockLanguage: 'typescript' }),
      codeMirrorPlugin({ codeBlockLanguages: CODE_BLOCK_LANGUAGES }),
      markdownShortcutPlugin(),
      diffSourcePlugin({
        viewMode: 'rich-text',
        diffMarkdown: diffMarkdown ?? markdown,
      }),
      toolbarPlugin({
        toolbarContents: () => (
          <DiffSourceToggleWrapper options={['rich-text', 'source', 'diff']}>
            <UndoRedo />
            <Separator />
            <BoldItalicUnderlineToggles />
            <CodeToggle />
            <Separator />
            <BlockTypeSelect />
            <Separator />
            <ListsToggle />
            <Separator />
            <CreateLink />
            <InsertTable />
            <InsertCodeBlock />
            <InsertThematicBreak />
          </DiffSourceToggleWrapper>
        ),
      }),
    ],
    // diffMarkdown captured cleanly on mount; external restores sync via setMarkdown
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  return (
    <div
      className={`rich-mdx-editor-wrap flex h-full min-h-[540px] flex-col ${
        theme === 'dark' ? 'dark-theme' : ''
      }`}
    >
      <MDXEditor
        ref={editorRef}
        markdown={markdown}
        placeholder={placeholder}
        onChange={(nextMarkdown) => {
          lastEmittedRef.current = nextMarkdown;
          onChange(nextMarkdown);
        }}
        plugins={plugins}
        className={`h-full min-h-[540px] flex-1 ${theme === 'dark' ? 'dark-theme' : ''}`}
        contentEditableClassName="rich-mdx-content max-w-none px-5 py-4 focus:outline-none"
      />
    </div>
  );
}
