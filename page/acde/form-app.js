const TEMPLATE_URL = '/acde/form-app-template.json'
const FORM = 'form1'
const INSERT_QUERY = 'insertRow'

const fieldOf = (column) => ({
  name: column.column_name,
  label: column.column_name,
  type: 'text',
  required: false,
  placeholder: '',
})

const insertMapping = (formId, columns) =>
  Object.fromEntries(
    columns.map((column) => [
      crypto.randomUUID(),
      {
        column: column.column_name,
        value: `{{components.${formId}.data.${column.column_name}}}`,
        columnId: column.column_id,
      },
    ]),
  )

export async function formAppImport(exportedTable, appName) {
  const template = await (await fetch(TEMPLATE_URL)).json()
  const [placeholder] = template.tooljet_database
  const definition = JSON.parse(JSON.stringify(template.app[0].definition).split(placeholder.id).join(exportedTable.id))
  const app = definition.appV2
  const form = app.components.find((component) => component.name === FORM)
  const insert = app.dataQueries.find((query) => query.name === INSERT_QUERY)
  const editable = exportedTable.schema.columns.filter((column) => !column.constraints_type?.is_primary_key)

  app.name = appName
  form.properties.title.value = appName
  form.properties.fields.value = `{{${JSON.stringify(editable.map(fieldOf))}}}`
  insert.options.create_row = insertMapping(form.id, editable)

  return {
    tooljet_version: template.tooljet_version,
    app: [{ definition, appName }],
    tooljet_database: [exportedTable],
  }
}
