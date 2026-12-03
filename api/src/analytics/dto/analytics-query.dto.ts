import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidationArguments,
  registerDecorator,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isValidTimeZone = (value: unknown): boolean => {
  if (typeof value !== "string" || value.length === 0) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

function IsTimeZone() {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: "isTimeZone",
      target: object.constructor,
      propertyName,
      validator: {
        validate: (value: unknown) => isValidTimeZone(value),
        defaultMessage: (args: ValidationArguments) =>
          `${args.property} must be an IANA time zone name, e.g. Europe/Kyiv`,
      },
    });
}

export class AnalyticsQueryDto {
  @ApiProperty({
    example: "2026-05-01",
    description: "First day of the range (calendar date, inclusive)",
  })
  @IsNotEmpty()
  @Matches(CALENDAR_DATE, { message: "from must be a YYYY-MM-DD date" })
  from!: string;

  @ApiProperty({
    example: "2026-05-31",
    description: "Last day of the range (calendar date, inclusive)",
  })
  @IsNotEmpty()
  @Matches(CALENDAR_DATE, { message: "to must be a YYYY-MM-DD date" })
  to!: string;

  @ApiProperty({
    required: false,
    example: "Europe/Kyiv",
    description:
      "IANA time zone the calendar dates are in (the viewer's browser zone). Defaults to UTC.",
  })
  @IsOptional()
  @IsString()
  @IsTimeZone()
  tz?: string;
}
