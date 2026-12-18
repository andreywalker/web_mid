import { Pipe, PipeTransform } from '@angular/core';
import { fromIsoDate } from '../core/dates';
import { CustomValue } from '../core/models';

/** Shows a custom field value by its type: Yes/No, a readable date, or the text. */
@Pipe({ name: 'customValue' })
export class CustomValuePipe implements PipeTransform {
  transform(v: CustomValue): string {
    if (v.type === 'BOOLEAN') return v.value === 'true' ? 'Yes' : 'No';
    if (v.type === 'DATE') return fromIsoDate(v.value).toLocaleDateString(undefined, { dateStyle: 'long' });
    return v.value;
  }
}
