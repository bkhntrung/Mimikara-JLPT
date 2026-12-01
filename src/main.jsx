import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { isLevel, loadLevelData } from './data/levels';
import './index.css';

const rootElement = document.getElementById('root');
const savedLevel = localStorage.getItem('mimikara_level');
const initialLevel = isLevel(savedLevel) ? savedLevel : 'N1';

rootElement.textContent = 'Đang tải từ vựng...';

loadLevelData(initialLevel)
  .then(() => {
    rootElement.textContent = '';
    ReactDOM.createRoot(rootElement).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
  })
  .catch((e) => {
    console.error('Failed to load level data', e);
    rootElement.textContent = 'Không tải được dữ liệu từ vựng. Hãy tải lại trang.';
  });
