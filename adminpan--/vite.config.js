import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative base so the built panel works from any subdirectory it is served
// from (e.g. /re/ or /revolut_api/backend/adminpanel/).
export default defineConfig({
  base: './',
  plugins: [react()],
})
