/** The name as it sounds, so that different spellings of one name become equal. */
export function sound(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .replace(/zh/g, "l")
      .replace(/([bcdgjkpt])h/g, "$1")
      .replace(/w/g, "v")
      .replace(/oo/g, "u")
      .replace(/ee/g, "i")
      .replace(/(.)\1+/g, "$1")
      // Telugu and Kannada names often lose their last "u": Angallu, Angal.
      .replace(/(?<=.{4})u$/, "")
  );
}
