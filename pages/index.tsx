import React, { useState } from 'react';
import Link from 'next/link';
import { PredictiveEditor } from '@/components/PredictiveEditor';

export default function Home() {
  return (
    <main className="min-h-screen p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        <header className="mb-8 text-center">
          <h1 className="text-3xl md:text-4xl font-bold mb-2">AIPredict</h1>
          <p className="text-lg text-gray-600 dark:text-gray-300">
            AIを活用した予測入力エディタ
          </p>
        </header>

        <div className="bg-white dark:bg-gray-800 p-4 md:p-6 rounded-lg shadow-lg">
          <PredictiveEditor />
        </div>

        <footer className="mt-8 text-center text-sm text-gray-500">
          <p>© 2024 AIPredict - 予測入力の新しいカタチ</p>
        </footer>
      </div>
    </main>
  );
} 