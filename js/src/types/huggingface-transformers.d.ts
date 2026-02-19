// Type declarations for optional peer dependency @huggingface/transformers
// This allows the build to succeed even when the package isn't installed

declare module "@huggingface/transformers" {
    export function pipeline(
        task: string,
        model: string,
        options?: {
            dtype?: "fp32" | "fp16" | "q8" | "q4" | "int8";
            progress_callback?: (progress: any) => void;
        }
    ): Promise<any>;

    export const env: {
        cacheDir: string;
    };
}
