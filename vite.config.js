import { defineConfig } from 'vite';

// H5 hosts may mount a game under a subdirectory rather than the domain root.
export default defineConfig({ base: './' });
