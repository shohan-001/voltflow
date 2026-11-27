var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
// https://vitejs.dev/config/
export default defineConfig(function (_a) {
    var mode = _a.mode, command = _a.command;
    var env = __assign(__assign({}, process.env), loadEnv(mode, __dirname, ''));
    if (command === 'build' && mode === 'production') {
        if (env.VITE_USE_MOCK === 'true') {
            throw new Error('Production build failed: VITE_USE_MOCK cannot be "true" in production mode. Set VITE_USE_MOCK=false.');
        }
        if (env.VITE_DEV_PREVIEW === 'true') {
            throw new Error('Production build failed: VITE_DEV_PREVIEW cannot be "true" in production mode. Set VITE_DEV_PREVIEW=false or remove it.');
        }
        var requiredEnv = [
            'VITE_SUPABASE_URL',
            'VITE_SUPABASE_ANON_KEY',
            'VITE_API_URL',
            'VITE_WS_URL',
            'VITE_SITE_URL',
        ];
        var missing = requiredEnv.filter(function (key) { return !env[key] || env[key].trim() === ''; });
        if (missing.length > 0) {
            throw new Error("Production build failed: Missing required environment variable(s): ".concat(missing.join(', '), "."));
        }
        if (!env.VITE_API_URL.startsWith('https://')) {
            throw new Error("Production build failed: VITE_API_URL must start with \"https://\" in production mode (got \"".concat(env.VITE_API_URL, "\"). Localhost exceptions are only allowed outside production mode."));
        }
        if (!env.VITE_WS_URL.startsWith('wss://')) {
            throw new Error("Production build failed: VITE_WS_URL must start with \"wss://\" in production mode (got \"".concat(env.VITE_WS_URL, "\"). Localhost exceptions are only allowed outside production mode."));
        }
        if (!env.VITE_SITE_URL.startsWith('https://')) {
            throw new Error("Production build failed: VITE_SITE_URL must start with \"https://\" in production mode (got \"".concat(env.VITE_SITE_URL, "\")."));
        }
    }
    var siteUrl = (env.VITE_SITE_URL || 'http://localhost:5173').replace(/\/+$/, '');
    var buildCommit = (env.VITE_GIT_COMMIT || env.VERCEL_GIT_COMMIT_SHA || 'unknown').trim() || 'unknown';
    return {
        define: {
            'import.meta.env.VITE_GIT_COMMIT': JSON.stringify(buildCommit),
        },
        plugins: [
            react(),
            {
                name: 'inject-site-url-meta',
                transformIndexHtml: function (html) {
                    return html.replace(/%VITE_SITE_URL%/g, siteUrl);
                },
            },
            {
                name: 'exclude-msw-in-production',
                closeBundle: function () {
                    if (command === 'build' && mode === 'production') {
                        var mswPath = path.resolve(__dirname, 'dist/mockServiceWorker.js');
                        if (fs.existsSync(mswPath)) {
                            fs.unlinkSync(mswPath);
                        }
                    }
                },
            },
        ],
        resolve: {
            alias: {
                '@': path.resolve(__dirname, './src'),
                '@smartmeter/shared': path.resolve(__dirname, '../../packages/shared/src'),
            },
        },
        server: {
            port: 5173,
        },
        test: {
            environment: 'jsdom',
            globals: true,
            setupFiles: ['./src/test/setup.ts'],
        },
    };
});
