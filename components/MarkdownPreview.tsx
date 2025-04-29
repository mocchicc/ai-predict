import React from 'react';

interface MarkdownPreviewProps {
  markdown: string;
}

// シンプルなMarkdownプレビュー実装
export function MarkdownPreview({ markdown }: MarkdownPreviewProps) {
  // 単純なmarkdownのHTMLへの変換
  const renderMarkdown = (text: string) => {
    // 見出し
    text = text.replace(/^# (.*$)/gm, '<h1>$1</h1>');
    text = text.replace(/^## (.*$)/gm, '<h2>$1</h2>');
    text = text.replace(/^### (.*$)/gm, '<h3>$1</h3>');
    
    // 太字と斜体
    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
    
    // リンク
    text = text.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    
    // 箇条書き
    text = text.replace(/^\- (.*$)/gm, '<li>$1</li>');
    text = text.replace(/<li>(.*)<\/li>/g, '<ul><li>$1</li></ul>');
    
    // 段落
    text = text.replace(/^\s*$(?:\r\n?|\n)/gm, '</p><p>');
    text = text.replace(/^(?!<[a-z])/gm, '<p>');
    text = text.replace(/<\/p><p>/g, '</p>\n<p>');
    
    return text;
  };
  
  return (
    <div className="markdown-preview prose dark:prose-invert max-w-none">
      <div 
        dangerouslySetInnerHTML={{ 
          __html: renderMarkdown(markdown) 
        }} 
      />
    </div>
  );
} 