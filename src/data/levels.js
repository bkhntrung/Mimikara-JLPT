// Dữ liệu từng cấp độ được tách thành file riêng và chỉ tải khi cần
const LOADERS = {
  N1: () => import('./mimikara_n1.json'),
  N2: () => import('./mimikara_n2.json'),
  N3: () => import('./mimikara_n3.json')
};

// Các cấp độ đã tải xong
export const DATASETS = {};

export async function loadLevelData(level) {
  if (!DATASETS[level]) {
    DATASETS[level] = (await LOADERS[level]()).default;
  }
  return DATASETS[level];
}

export const isLevel = (level) => Object.hasOwn(LOADERS, level ?? '');
