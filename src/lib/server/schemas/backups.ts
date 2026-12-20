import { z } from 'zod';

/** Request shape for creating a manual backup; the action takes no parameters. */
export const createBackupSchema = z.strictObject({});
