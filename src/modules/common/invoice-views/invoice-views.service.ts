import type { AppModule } from '../apps/apps.models.js';
import {
  createInvoiceView, deleteInvoiceView, listInvoiceViews, runInvoiceView, updateInvoiceView,
} from './invoice-views.dal.js';
import type { InvoiceViewInput, InvoiceViewQuery } from './invoice-views.models.js';

// Invoice list views of an application module. Visibility and the creator-only rule are checked by the database.

export const listAppInvoiceViews = (appModule: AppModule, userId: string) => listInvoiceViews(appModule.moduleId, userId);

export const createAppInvoiceView = (appModule: AppModule, userId: string, view: InvoiceViewInput) =>
  createInvoiceView(appModule.moduleId, userId, view);

export const updateAppInvoiceView = (appModule: AppModule, viewId: string, userId: string, view: InvoiceViewInput) =>
  updateInvoiceView(appModule.moduleId, viewId, userId, view);

export const deleteAppInvoiceView = (appModule: AppModule, viewId: string, userId: string) =>
  deleteInvoiceView(appModule.moduleId, viewId, userId);

export const runAppInvoiceView = (appModule: AppModule, userId: string, query: InvoiceViewQuery) =>
  runInvoiceView(appModule.moduleId, userId, query);
