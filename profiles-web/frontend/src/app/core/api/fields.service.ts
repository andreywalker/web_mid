import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { FieldDef, FieldType } from '../models';

@Injectable({ providedIn: 'root' })
export class FieldsService {
  private http = inject(HttpClient);
  private url = '/api/fields';

  list(): Observable<FieldDef[]> {
    return this.http.get<FieldDef[]>(this.url);
  }

  create(name: string, type: FieldType): Observable<FieldDef> {
    return this.http.post<FieldDef>(this.url, { name, type });
  }

  update(id: string, changes: { name?: string; type?: FieldType }): Observable<FieldDef> {
    return this.http.patch<FieldDef>(`${this.url}/${id}`, changes);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
