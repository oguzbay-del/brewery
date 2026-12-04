# UIQ-09 Kit inventory

At main `a8137fd`, these controls use React Aria Components: Button, Toggle, SelectField, Dialog, Checkbox, ComboBox, DatePicker, Menu, NumberField, Popover, RadioGroup, SearchField, SegmentedControl, Tabs, TextField, Tooltip, DataTable, InspectorPanel and Toolbar. FieldGroup uses a native fieldset and legend. The gallery has examples for the listed form and overlay controls, DataTable, SegmentedControl, Tabs and Toolbar.

FormField keeps its render-prop API for arbitrary controls. It uses React Aria Label and Text for the existing label and description. Its error remains a native alert: React Aria FieldError requires validation context that this API does not provide. The caller still supplies the invalid state and links the generated IDs. A future API design can resolve that context gap without changing existing screen behavior.
