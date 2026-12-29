import { Copy, Save } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Checkbox,
  Combobox,
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
  InputOtp,
  Label,
  NativeSelect,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectRoot,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  Slider,
  Switch,
  Textarea,
  Toggle,
  ToggleGroup,
  ToggleGroupItem,
} from "../index.ts";

function InputGroupExamples() {
  return (
    <>
      <InputGroup>
        <InputGroupAddon>https://</InputGroupAddon>
        <InputGroupInput aria-label="Share domain" placeholder="lectern.example" />
        <InputGroupAddon align="inline-end">
          <InputGroupButton aria-label="Copy link" size="icon-xs">
            <Copy aria-hidden="true" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <InputGroup>
        <InputGroupTextarea aria-label="Prompt notes" placeholder="Add speaker guidance" />
        <InputGroupAddon align="block-end">
          <InputGroupText>Markdown supported</InputGroupText>
          <InputGroupButton className="ms-auto" variant="outline">
            Insert
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </>
  );
}

function OtpExamples() {
  return (
    <>
      <InputOtp aria-label="Verification code" length={4} />
      <InputOTP aria-label="Two-factor code" length={4}>
        <InputOTPGroup>
          <InputOTPSlot />
          <InputOTPSlot aria-label="Two-factor code digit 2" />
        </InputOTPGroup>
        <InputOTPSeparator />
        <InputOTPGroup>
          <InputOTPSlot aria-label="Two-factor code digit 3" />
          <InputOTPSlot aria-label="Two-factor code digit 4" />
        </InputOTPGroup>
      </InputOTP>
    </>
  );
}

function TitleForm() {
  const [title, setTitle] = useState("");
  const [saved, setSaved] = useState<string>();
  const invalid = saved === "";
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(title.trim());
      }}
      className="grid gap-2"
    >
      <Field invalid={invalid}>
        <FieldLabel>Deck title</FieldLabel>
        <Input required value={title} onValueChange={setTitle} placeholder="Q4 Review" />
        <FieldDescription>Visible to invited Guests.</FieldDescription>
        <FieldError match={invalid}>Title is required.</FieldError>
      </Field>
      <Button type="submit">
        Save <Save aria-hidden="true" data-icon="inline-end" />
      </Button>
      <output aria-label="Saved title">{saved}</output>
    </form>
  );
}

export function ComposableInputs() {
  return (
    <FieldSet>
      <FieldLegend>Share settings</FieldLegend>
      <FieldGroup>
        <TitleForm />
        <Field orientation="horizontal">
          <FieldContent>
            <FieldTitle>Summary note</FieldTitle>
            <FieldDescription>Shown in the link preview.</FieldDescription>
          </FieldContent>
          <Textarea aria-label="Summary" placeholder="Short overview" />
        </Field>
        <FieldSeparator>Inputs</FieldSeparator>
        <InputGroupExamples />
        <OtpExamples />
      </FieldGroup>
    </FieldSet>
  );
}

function ToggleAndRadioExamples() {
  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox aria-label="Allow downloads" />
        <Switch aria-label="Live updates" />
        <Toggle aria-label="Bold">Bold</Toggle>
        <ToggleGroup aria-label="Alignment" size="sm" variant="outline">
          <ToggleGroupItem value="start">Start</ToggleGroupItem>
          <ToggleGroupItem value="end">End</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <RadioGroup aria-label="Publishing mode" defaultValue="manual">
        <div className="flex items-center gap-2 text-sm">
          <RadioGroupItem id="mode-manual" value="manual" />
          <Label htmlFor="mode-manual">Manual publishing</Label>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <RadioGroupItem id="mode-live" value="live" />
          <Label htmlFor="mode-live">Live updates</Label>
        </div>
      </RadioGroup>
    </>
  );
}

export function ChoiceControls() {
  return (
    <>
      <NativeSelect aria-label="Artifact type" defaultValue="slides">
        <option value="slides">Slides</option>
      </NativeSelect>
      <ToggleAndRadioExamples />
      <Select items={[{ value: "slides", label: "Slides" }]} label="Select type" />
      <SelectRoot defaultValue="review">
        <SelectTrigger aria-label="Review stage">
          <SelectValue placeholder="Choose stage" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Workflow</SelectLabel>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="review">In review</SelectItem>
          </SelectGroup>
          <SelectSeparator />
          <SelectItem value="published">Published</SelectItem>
        </SelectContent>
      </SelectRoot>
      <Combobox items={["Authorship", "Executive"]} label="Theme" />
      <Slider aria-label="Zoom" defaultValue={50} />
      <Slider aria-label="Slide range" defaultValue={[20, 80]} />
    </>
  );
}
