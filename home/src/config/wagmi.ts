import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';

export const config = getDefaultConfig({
  appName: 'Flux Finance',
  projectId: 'b57ee97dc0f74e089c7d1c64b4fa2f2e',
  chains: [sepolia],
  ssr: false,
});
