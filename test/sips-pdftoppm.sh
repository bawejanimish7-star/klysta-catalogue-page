#!/bin/sh
# Stands in for pdftoppm on a Mac: the last two arguments are the PDF and the output name.
while [ $# -gt 2 ]; do shift; done
exec sips -s format png "$1" --out "$2.png"
