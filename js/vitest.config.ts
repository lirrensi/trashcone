import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        // Run tests serially to avoid database conflicts
        singleFork: true,
        // Test file patterns
        include: ["tests/**/*.test.ts"],
        // Global test timeout
        testTimeout: 30000,
        // Setup files
        setupFiles: [],
        // Coverage configuration
        coverage: {
            provider: "v8",
            reporter: ["text", "json", "html"],
            include: ["src/**/*.ts"],
            exclude: ["src/test.ts", "src/types/**"],
        },
    },
});
