import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { HistoryEntry, Page } from '../models';

@Injectable({ providedIn: 'root' })
export class HistoryService {
  private http = inject(HttpClient);

  list(page: number, page_size: number): Observable<Page<HistoryEntry>> {
    return this.http.get<Page<HistoryEntry>>('/api/history', { params: { page, page_size } });
  }
}
